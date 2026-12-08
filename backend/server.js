import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

const root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.API_PORT||43125);
const mongoUri=process.env.MONGODB_URI;
if(!mongoUri){console.error('MONGODB_URI is missing. Copy .env.example to .env and set your MongoDB connection string.');process.exit(1)}
const sessions=new Map();
const sampleItems=[
 {id:1,title:'Double-door refrigerator',category:'Appliances',price:8500,condition:'Good',location:'Indiranagar, Bengaluru',image:'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?auto=format&fit=crop&w=900&q=85',description:'Working well, clean inside, a few small marks on the side. Pickup only.'},
 {id:2,title:'Solid wood study desk',category:'Furniture',price:3200,condition:'Like new',location:'Koramangala, Bengaluru',image:'https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=900&q=85',description:'Sturdy desk with two drawers. Recently polished and ready for a new home.'},
 {id:3,title:'Bicycle — 7 speed',category:'Sports',price:4500,condition:'Good',location:'Jayanagar, Bengaluru',image:'https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=900&q=85',description:'Comfortable city bicycle, gears and brakes work properly.'},
 {id:4,title:'Front-load washing machine',category:'Appliances',price:6800,condition:'Good',location:'HSR Layout, Bengaluru',image:'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=900&q=85',description:'Fully working 6 kg washer. Selling because we are moving.'},
 {id:5,title:'Reading chair',category:'Furniture',price:1800,condition:'Used',location:'Malleshwaram, Bengaluru',image:'https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?auto=format&fit=crop&w=900&q=85',description:'Comfortable armchair with washable cushion cover.'},
 {id:6,title:'LED television, 32 inch',category:'Electronics',price:5200,condition:'Like new',location:'Whitefield, Bengaluru',image:'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?auto=format&fit=crop&w=900&q=85',description:'Clear picture, HDMI and remote included.'}
];
const passwordHash=(password,salt=crypto.randomBytes(16).toString('hex'))=>({salt,hash:crypto.scryptSync(password,salt,64).toString('hex')});
const client=new MongoClient(mongoUri,{serverSelectionTimeoutMS:8000});
await client.connect();
const db=client.db(process.env.MONGODB_DATABASE||'second_hand_market');
const users=db.collection('users');
const items=db.collection('items');
const responses=db.collection('responses');
const settings=db.collection('settings');
await Promise.all([users.createIndex({username:1},{unique:true}),items.createIndex({id:1},{unique:true}),responses.createIndex({id:1},{unique:true})]);

// Import the previous local JSON database once, when these MongoDB collections are empty.
const importMarker=await settings.findOne({_id:'local-json-import-v1'});
if(!importMarker){
 const oldFile=path.join(root,'data','market.json');
 let old={};if(fs.existsSync(oldFile)){try{old=JSON.parse(fs.readFileSync(oldFile,'utf8'))}catch(error){console.error('Could not import backend/data/market.json:',error.message)}}
 if(await users.countDocuments()===0){
  const existing=Array.isArray(old.users)?old.users:[];
  if(existing.length)await users.insertMany(existing.map(({id,...u})=>({...u,legacyId:id})),{ordered:false});
  else await users.insertMany([
   {username:'admin',role:'admin',...passwordHash(process.env.ADMIN_PASSWORD||'admin123')},
   {username:'user',role:'user',...passwordHash('user123')}
  ]);
 }
 if(await items.countDocuments()===0){const existing=Array.isArray(old.items)?old.items:sampleItems;if(existing.length)await items.insertMany(existing)}
 if(await responses.countDocuments()===0&&Array.isArray(old.responses)&&old.responses.length)await responses.insertMany(old.responses);
 await settings.insertOne({_id:'local-json-import-v1',importedAt:new Date()});
}
console.log(`Connected to MongoDB database "${db.databaseName}"`);
console.log(`Second Hand Market API running at http://localhost:${port}`);

function send(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Credentials':'true','Vary':'Origin',...headers});res.end(JSON.stringify(data));}
function readBody(req){return new Promise((resolve,reject)=>{let body='';req.on('data',chunk=>{body+=chunk;if(body.length>1_000_000)reject(new Error('Request too large'))});req.on('end',()=>{try{resolve(body?JSON.parse(body):{})}catch{reject(new Error('Invalid JSON'))}});req.on('error',reject)})}
function userFor(req){const m=(req.headers.cookie||'').match(/(?:^|;\s*)reuse_session=([^;]+)/);return m?sessions.get(m[1])||null:null;}
function requireUser(req,res,admin=false){const user=userFor(req);if(!user){send(res,401,{error:'Please log in first.'});return null}if(admin&&user.role!=='admin'){send(res,403,{error:'Admin access required.'});return null}return user;}
const safeUser=user=>({id:String(user._id),username:user.username,role:user.role});
const server=http.createServer(async(req,res)=>{
 if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'});return res.end()}
 const route=new URL(req.url,'http://localhost').pathname;
 try{
  if(route==='/api/health')return send(res,200,{ok:true,database:db.databaseName});
  if(route==='/api/auth/login'&&req.method==='POST'){
   const {username,password}=await readBody(req);const user=await users.findOne({username:String(username||'').trim().toLowerCase()});
   const candidate=user?crypto.scryptSync(String(password||''),user.salt,64):Buffer.alloc(64);
   if(!user||!crypto.timingSafeEqual(candidate,Buffer.from(user.hash,'hex')))return send(res,401,{error:'Incorrect username or password.'});
   const sid=crypto.randomBytes(32).toString('hex');sessions.set(sid,safeUser(user));return send(res,200,{user:safeUser(user)},{'Set-Cookie':`reuse_session=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`});
  }
  if(route==='/api/auth/me'&&req.method==='GET'){const user=userFor(req);return user?send(res,200,{user}):send(res,401,{error:'Not signed in.'})}
  if(route==='/api/auth/logout'&&req.method==='POST'){const m=(req.headers.cookie||'').match(/(?:^|;\s*)reuse_session=([^;]+)/);if(m)sessions.delete(m[1]);return send(res,200,{ok:true},{'Set-Cookie':'reuse_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'})}
  if(route==='/api/items'&&req.method==='GET'){if(!requireUser(req,res))return;return send(res,200,{items:await items.find({}, {_id:0}).sort({id:-1}).toArray()})}
  if(route==='/api/items'&&req.method==='POST'){
   const user=requireUser(req,res);if(!user)return;const d=await readBody(req);if(!d.title||!d.description)return send(res,400,{error:'Item name and description are required.'});
   const item={id:Date.now(),title:String(d.title).trim(),category:String(d.category||'Home & garden'),price:Math.max(0,Number(d.price)||0),condition:String(d.condition||'Used'),location:`${String(d.location||'').trim()}, Bengaluru`,image:'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=900&q=85',description:String(d.description).trim(),seller:user.username};await items.insertOne(item);return send(res,201,{item});
  }
  const itemRoute=route.match(/^\/api\/items\/(\d+)$/);
  if(itemRoute&&req.method==='PUT'){
   if(!requireUser(req,res,true))return;const d=await readBody(req);const result=await items.updateOne({id:Number(itemRoute[1])},{$set:{title:String(d.title||'').trim(),price:Math.max(0,Number(d.price)||0)}});if(!result.matchedCount)return send(res,404,{error:'Item not found.'});return send(res,200,{item:await items.findOne({id:Number(itemRoute[1])},{projection:{_id:0}})});
  }
  if(itemRoute&&req.method==='DELETE'){
   if(!requireUser(req,res,true))return;const result=await items.deleteOne({id:Number(itemRoute[1])});if(!result.deletedCount)return send(res,404,{error:'Item not found.'});return send(res,200,{ok:true});
  }
  if(route==='/api/responses'&&req.method==='GET'){if(!requireUser(req,res,true))return;return send(res,200,{responses:await responses.find({}, {_id:0}).sort({id:-1}).toArray()})}
  if(route==='/api/responses'&&req.method==='POST'){
   const buyer=requireUser(req,res);if(!buyer)return;const d=await readBody(req);const item=await items.findOne({id:Number(d.itemId)},{projection:{_id:0}});if(!item)return send(res,404,{error:'This item is no longer available.'});
   const response={id:Date.now(),itemId:item.id,itemTitle:item.title,itemPrice:item.price,buyerName:String(d.buyerName||buyer.username).trim(),buyerEmail:String(d.buyerEmail||''),buyerPhone:String(d.buyerPhone||''),createdAt:new Date().toLocaleString()};await responses.insertOne(response);return send(res,201,{response});
  }
  return send(res,404,{error:'API route not found.'});
 }catch(error){console.error(error);return send(res,500,{error:error.message||'Server error.'})}
});
server.listen(port);
process.on('SIGINT',async()=>{server.close();await client.close();process.exit(0)});
process.on('SIGTERM',async()=>{server.close();await client.close();process.exit(0)});
