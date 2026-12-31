'use strict';
// Writes SQL that stores a large JSON text in app_state(key) in <100 KB statements (D1 statement limit),
// for seeding an isolated preview/test D1 database. Usage: node scripts/d1-seed-sql.cjs <key> <in.json> <out.sql>
const fs=require('fs');
const [key,input,output]=process.argv.slice(2);
if(!key||!input||!output){console.error('usage: d1-seed-sql.cjs <key> <in> <out>');process.exit(2);}
const text=fs.readFileSync(input,'utf8');
const q=s=>"'"+s.replace(/'/g,"''")+"'";
const lines=["INSERT OR REPLACE INTO app_state(key,value,updated_at) VALUES("+q(key)+",'',datetime('now'));"];
for(let i=0;i<text.length;i+=30000)lines.push("UPDATE app_state SET value=value||"+q(text.slice(i,i+30000))+" WHERE key="+q(key)+";");
fs.writeFileSync(output,lines.join('\n')+'\n');
console.log('statements',lines.length,'chars',text.length);
