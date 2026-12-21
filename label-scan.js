/* Label scanner, page side  (Dec 21 2026) · SHELVED, OFF.
   Loaded only when the page's LP_FEATURES.labelScan is true. Jayme: build it now, release it later
   as a feature drop. Release steps: ~/Legacy-Performance-App/supabase/functions/scan-label/README.md

   Flow: camera -> the photo is shrunk on the phone -> scan-label function (Claude reads the label)
   -> the member checks and fixes the numbers -> only then is it saved to their My Foods.
   Test without the server: on localhost, ?feature=labelScan&mock=1 returns a sample label. */
(function(){
  var FN='https://gtvzoxfudbxchreuydfq.supabase.co/functions/v1/scan-label';
  var MOCK=/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('mock')==='1';
  var FIELDS=[['name','Food','text'],['brand','Brand','text'],['serving_label','Serving size (as printed)','text'],['serving_g','Grams per serving','num'],
    ['calories','Calories','num'],['protein_g','Protein g','num'],['carbs_g','Carbs g','num'],['fat_g','Fat g','num'],['fiber_g','Fiber g','num'],['sugar_g','Sugar g','num'],['sodium_mg','Sodium mg','num']];
  var css='#lsSheet{position:fixed;inset:0;z-index:9000;background:rgba(28,28,28,.45);display:flex;align-items:flex-end;justify-content:center}'
    +'#lsSheet .in{background:#fff;width:100%;max-width:520px;max-height:92vh;overflow:auto;border-radius:20px 20px 0 0;padding:20px 18px 28px;box-sizing:border-box}'
    +'#lsSheet h2{margin:0 0 4px;font-size:22px;font-weight:900;text-transform:uppercase}#lsSheet p{margin:6px 0 14px;color:var(--body,#3d3f3b);font-size:16px}'
    +'#lsSheet .g{display:grid;grid-template-columns:1fr 1fr;gap:10px}#lsSheet label{display:block;font-size:13.5px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--muted,#4f534b)}'
    +'#lsSheet input[type=text],#lsSheet input[type=number]{width:100%;box-sizing:border-box;margin-top:4px;padding:11px 12px;font:inherit;font-size:17px;border:1.5px solid var(--field-line,#B9BEB3);border-radius:12px;background:var(--field,#F4F5F1)}'
    +'#lsSheet .wide{grid-column:1/-1}#lsSheet .row{display:flex;gap:10px;margin-top:16px}#lsSheet .row .btn{flex:1}'
    +'#lsSheet .note{font-size:14.5px;background:var(--gold-soft,#F7F2E3);border-radius:12px;padding:10px 12px;margin:12px 0}'
    +'#lsSheet .err{color:#A8432F;font-weight:700}';
  function el(h){ var d=document.createElement('div'); d.innerHTML=h; return d.firstElementChild; }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function close(){ var s=document.getElementById('lsSheet'); if(s) s.remove(); }
  function sheet(inner){ close(); if(!document.getElementById('lsCss')){ var st=document.createElement('style'); st.id='lsCss'; st.textContent=css; document.head.appendChild(st); }
    var s=el('<div id="lsSheet"><div class="in">'+inner+'</div></div>'); s.addEventListener('click',function(e){ if(e.target===s) close(); }); document.body.appendChild(s); return s; }

  /* Shrink to ~1,200 px on the long side, JPEG. Keeps the upload small and fast on a phone. */
  function shrink(file){ return new Promise(function(ok,bad){ var img=new Image(), url=URL.createObjectURL(file);
    img.onload=function(){ var k=Math.min(1,1200/Math.max(img.width,img.height)), c=document.createElement('canvas');
      c.width=Math.round(img.width*k); c.height=Math.round(img.height*k); c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg',0.85).split(',')[1]); };
    img.onerror=function(){ URL.revokeObjectURL(url); bad(new Error('read')); }; img.src=url; }); }

  function token(){ var sb=window.MB_SB; return sb ? sb.auth.getSession().then(function(r){ return r.data&&r.data.session&&r.data.session.access_token; }) : Promise.resolve(null); }

  function scan(b64){
    if(MOCK) return new Promise(function(ok){ setTimeout(function(){ ok({ok:true,scans_left:19,label:{readable:true,problem:null,name:'Plain nonfat Greek yogurt',brand:'Sample',serving_label:'3/4 cup (170g)',serving_g:170,servings_per_container:4.5,calories:90,protein_g:16,carbs_g:6,fat_g:0,fiber_g:0,sugar_g:5,added_sugar_g:0,sodium_mg:60}}); },700); });
    return token().then(function(t){ if(!t) return {ok:false,message:'Sign in to scan a label.'};
      return fetch(FN,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+t},body:JSON.stringify({image:b64,media_type:'image/jpeg'})})
        .then(function(r){ return r.json(); }); });
  }

  function confirm(res){
    var L=res.label||{};
    var g=FIELDS.map(function(f){ var v=L[f[0]]; return '<div class="'+(f[2]==='text'?'wide':'')+'"><label>'+f[1]+'<input type="'+(f[2]==='num'?'number':'text')+'" inputmode="'+(f[2]==='num'?'decimal':'text')+'" data-f="'+f[0]+'" value="'+esc(v)+'"></label></div>'; }).join('');
    var s=sheet('<h2>Check the numbers</h2><p>Fix anything that looks off. These are per serving, as packaged'+(/pasta|rice|oat|quinoa|lentil|bean/i.test(L.name||'')?' (dry)':'')+'.</p>'
      +'<div class="g">'+g+'</div><div class="note">Saved foods show up in My Foods on every device.'+(res.scans_left!=null?' '+res.scans_left+' scans left today.':'')+'</div>'
      +'<div class="row"><button class="btn ghost" data-ls="again">Scan again</button><button class="btn" data-ls="save">Save to My Foods</button></div><p class="err" id="lsErr" hidden></p>');
    s.querySelector('[data-ls=again]').onclick=open;
    s.querySelector('[data-ls=save]').onclick=function(){
      var row={source:'label_scan',state:'as packaged',servings_per_container:L.servings_per_container,added_sugar_g:L.added_sugar_g};
      s.querySelectorAll('[data-f]').forEach(function(i){ var k=i.dataset.f; row[k==='calories'?'kcal':k]= i.type==='number' ? (i.value===''?null:+i.value) : (i.value.trim()||null); });
      var bad=!row.name ? 'Give the food a name.' : !(row.kcal>=0&&row.kcal!==null) ? 'Calories are needed.' : '';
      var er=s.querySelector('#lsErr'); if(bad){ er.hidden=false; er.textContent=bad; return; }
      ['protein_g','carbs_g','fat_g'].forEach(function(k){ if(row[k]==null) row[k]=0; });
      if(MOCK||!window.MB_SB){ var k='lp_my_foods', a=JSON.parse(localStorage.getItem(k)||'[]'); a.unshift(Object.assign({id:'local-'+Date.now()},row)); localStorage.setItem(k,JSON.stringify(a)); done(row); return; }
      window.MB_SB.from('my_foods').insert(row).then(function(r){ if(r.error){ er.hidden=false; er.textContent='Could not save yet. Try again in a minute.'; console.warn('my_foods',r.error.message); } else done(row); });
    };
  }
  function done(row){ var s=sheet('<h2>Saved</h2><p><b>'+esc(row.name)+'</b> is in My Foods: '+esc(row.kcal)+' calories and '+esc(row.protein_g)+' g protein per serving.</p><div class="row"><button class="btn ghost" data-ls="more">Scan another</button><button class="btn" data-ls="close">Done</button></div>');
    s.querySelector('[data-ls=more]').onclick=open; s.querySelector('[data-ls=close]').onclick=close;
    document.dispatchEvent(new CustomEvent('lp:myfood',{detail:row})); }

  function open(){
    var s=sheet('<h2>Scan a label</h2><p>Take a photo of the Nutrition Facts panel. Get the whole panel in, flat and in good light.</p>'
      +'<input type="file" accept="image/*" capture="environment" id="lsFile" hidden>'
      +'<div class="row"><button class="btn ghost" data-ls="close">Cancel</button><button class="btn" data-ls="take">📷 Take the photo</button></div><p id="lsMsg"></p>');
    var f=s.querySelector('#lsFile'); s.querySelector('[data-ls=take]').onclick=function(){ f.click(); }; s.querySelector('[data-ls=close]').onclick=close;
    f.onchange=function(){ if(!f.files||!f.files[0]) return; var m=s.querySelector('#lsMsg'); m.className=''; m.textContent='Reading the label...';
      shrink(f.files[0]).then(scan).then(function(res){
        if(res && res.label && res.label.readable) confirm(res);
        else { m.className='err'; m.textContent=(res&&(res.message||(res.label&&res.label.problem)))||'We couldn\'t read that one. Try another photo.'; }
      }).catch(function(){ m.className='err'; m.textContent='Something went wrong. Try again.'; }); };
  }
  window.LabelScan={open:open};
})();
