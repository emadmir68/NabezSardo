// Isolated visual preview. Only public, read-only production data is accessible.
const origin='https://nabzesardo.ir';
export default {async fetch(request,env){
 const url=new URL(request.url),p=url.pathname;
 const headers={'x-robots-tag':'noindex, nofollow, noarchive','cache-control':'no-store'};
 if(!['GET','HEAD'].includes(request.method))return new Response('Read-only design preview',{status:403,headers});
 if(p==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{...headers,'content-type':'text/plain'}});
 if(p==='/api/gemini/view')return new Response(null,{status:204,headers});
 if(['/api/gemini/articles','/api/gemini/article','/api/gemini/config','/api/gemini/followups'].includes(p)||p.startsWith('/uploads/')){
   const upstream=await fetch(origin+p+url.search,{method:request.method,headers:{accept:request.headers.get('accept')||'*/*'},redirect:'manual'});
   const h=new Headers(upstream.headers);h.delete('set-cookie');h.set('x-robots-tag',headers['x-robots-tag']);h.set('cache-control','no-store');
   return new Response(upstream.body,{status:upstream.status,headers:h});
 }
 if(p.startsWith('/api/')||p.startsWith('/admin')||p==='/studio')return new Response('Read-only preview',{status:403,headers});
 const assetRequest=request.method==='HEAD'?new Request(url.toString(),{method:'GET',headers:request.headers}):request;
 const asset=await env.ASSETS.fetch(assetRequest);const h=new Headers(asset.headers);h.set('x-robots-tag',headers['x-robots-tag']);h.set('cache-control','no-store');return new Response(request.method==='HEAD'?null:asset.body,{status:asset.status,headers:h});
}};