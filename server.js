import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const dir=resolve(process.env.DATA_DIR||'data'),root=resolve('.'); mkdirSync(dir,{recursive:true});
const file=resolve(dir,'owner-key.txt');if(!process.env.OWNER_KEY&&!existsSync(file))writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});
const key=process.env.OWNER_KEY||readFileSync(file,'utf8').trim(),hash=s=>createHash('sha256').update(s).digest();
const db=new DatabaseSync(resolve(dir,'events.sqlite'));db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,email TEXT,event TEXT,guests INTEGER,date TEXT,venue TEXT,notes TEXT,status TEXT DEFAULT 'New',created TEXT DEFAULT CURRENT_TIMESTAMP)");
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg'};
http.createServer(async(req,res)=>{
 const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
 try{const p=new URL(req.url,'http://localhost').pathname;
 if(p!='/api/enquiries'){
 const assets={'/':'index.html','/owner':'owner.html','/style.css':'style.css','/form.js':'form.js','/owner.js':'owner.js','/assets/hero.jpg':'hero.jpg','/assets/logo.png':'logo.png','/assets/mark.png':'mark.png'}; if(!Object.hasOwn(assets,p))return send(404,{error:'Page missing'}); const path=resolve(root,assets[p]);
 if(!path.startsWith(root+sep)||!types[extname(path)]||!existsSync(path))return send(404,{error:'Page missing'});
 res.writeHead(200,{'Content-Type':types[extname(path)],'X-Content-Type-Options':'nosniff'});return res.end(readFileSync(path))}
 if(!['GET','POST','PATCH'].includes(req.method))return send(405,{error:'Unsupported method'});
 if(req.method!=='POST'&&!timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+key)))return send(401,{error:'Owner login required.'});
 if(req.method==='GET')return send(200,db.prepare('SELECT * FROM events ORDER BY id DESC').all());
 if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'Expected JSON'});
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>6000)return send(413,{error:'Form too long'})}
 let b;try{b=JSON.parse(raw)}catch{return send(400,{error:'Invalid form'})}
 if(req.method==='PATCH'){if(!Number.isSafeInteger(b?.id)||!['New','Contacted','Quote sent','Booked','Closed'].includes(b.status))return send(400,{error:'Invalid update'});
 const update=db.prepare('UPDATE events SET status=? WHERE id=?').run(b.status,b.id);return send(update.changes?200:404,{ok:!!update.changes})}
 const [name,phone,email,event,date,venue,notes]=['name','phone','email','event','date','venue','notes'].map(k=>typeof b?.[k]==='string'?b[k].trim():'');
 const guests=Number(b?.guests);
 if(!name||name.length>90||!/^\+?[\d ()-]{7,23}$/.test(phone)||phone.replace(/\D/g,'').length<7||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200||!event||event.length>120||!Number.isSafeInteger(guests)||guests<1||guests>100000||notes.length>800||venue.length>200||(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)))return send(400,{error:'Please check the event and contact details.'});
 const r=db.prepare('INSERT INTO events(name,phone,email,event,guests,date,venue,notes) VALUES(?,?,?,?,?,?,?,?)').run(name,phone,email,event,guests,date,venue,notes);return send(201,{reference:'OM-'+r.lastInsertRowid});
 }catch{if(!res.headersSent)send(500,{error:'Please try again or call us.'});else res.end()}
}).listen(Number(process.env.PORT||39128),process.env.HOST||'127.0.0.1');
