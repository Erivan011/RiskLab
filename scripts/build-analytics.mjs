import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {analyticsMarket} from '../web/analytics-market.mjs';
const sha8=async path=>createHash('sha256').update(await readFile(path)).digest('hex').slice(0,8);
const snapshot=JSON.parse(await readFile('web/market-snapshot.json','utf8'));
const payload=analyticsMarket(snapshot);
const [edCssHash,anCssHash,anAppHash]=await Promise.all([sha8('web/editorial.css'),sha8('web/analytics.css'),sha8('web/analytics-app.mjs')]);
const hashes={'editorial.css':edCssHash,'analytics.css':anCssHash,'analytics-app.mjs':anAppHash};
const html=(await readFile('design/analytics.html','utf8'))
  .replace('/*__ANALYTICS_DATA__*/',()=>JSON.stringify(payload).replaceAll('<','\\u003c'))
  .replace(/(href|src)="\.\/(editorial\.css|analytics\.css|analytics-app\.mjs)(?:\?v=[0-9a-f]{8})?"/g,(_,attr,file)=>`${attr}="./${file}?v=${hashes[file]}"`);
await writeFile('web/analytics.html',html);
console.log('Portfolio analytics: sourced historical dataset embedded for offline calculations.');
