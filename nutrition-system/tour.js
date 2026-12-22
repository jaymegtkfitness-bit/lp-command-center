/* NUTRITION SYSTEM TOUR (Jayme, Dec 21 2026)
   "Every new setup has the tour of the nutrition system ... same tour as a normal app."
   First visit on a device: a step-by-step spotlight walks them through Setup, My meals, Groceries,
   Saved and the Meal Builder. Runs once (localStorage), replays from the "Tour" button or ?tour=1.
   Basic plans (Meal Builder only) get the short version. No em dashes in member copy. */
(function(){
  var KEY='lp_ns_tour_v1';
  var css='#nsT{position:fixed;inset:0;z-index:9000}'
    +'#nsT .ring{position:fixed;border-radius:14px;box-shadow:0 0 0 9999px rgba(20,22,18,.62);transition:all .25s ease;pointer-events:none}'
    +'#nsT .ring.none{width:0;height:0;left:50%;top:40%}'
    +'#nsT .tip{position:fixed;left:12px;right:12px;max-width:420px;margin:0 auto;background:#fff;border-radius:16px;padding:18px 18px 14px;box-shadow:0 10px 40px rgba(0,0,0,.25);font-family:Montserrat,system-ui,sans-serif;color:#1C1C1C}'
    +'#nsT .step{font-size:12.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#8A7638;margin-bottom:6px}'
    +'#nsT h3{margin:0 0 6px;font-size:19px;font-weight:900}'
    +'#nsT p{margin:0;font-size:15.5px;line-height:1.5;color:#3d3f3b}'
    +'#nsT .row{display:flex;align-items:center;justify-content:space-between;margin-top:14px;gap:10px}'
    +'#nsT .dots{display:flex;gap:5px}#nsT .dots i{width:7px;height:7px;border-radius:50%;background:#DCE1D8}#nsT .dots i.on{background:#4A5C3E}'
    +'#nsT .skip{white-space:nowrap;background:none;border:0;color:#4f534b;font:inherit;font-size:14.5px;font-weight:700;cursor:pointer;padding:8px 4px}'
    +'#nsT .nx{display:flex;gap:8px}'
    +'#nsT .bk{background:#fff;color:#4A5C3E;border:1.5px solid #4A5C3E;border-radius:12px;padding:10px 14px;font:inherit;font-weight:800;font-size:15px;cursor:pointer}'
    +'#nsT .go{background:#4A5C3E;color:#fff;border:0;border-radius:12px;padding:11px 18px;font:inherit;font-weight:800;font-size:15px;cursor:pointer}'
    +'.nsTourBtn{appearance:none;border:1.5px solid #DCE1D8;background:#fff;border-radius:999px;padding:5px 11px;font:inherit;font-size:13.5px;font-weight:800;color:#4A5C3E;cursor:pointer;margin-left:auto;margin-right:10px}';

  function steps(o){
    var full=[
      {t:'Welcome to your Nutrition System',b:'A quick tour so you know where everything lives. About a minute. Start with Setup: it is your intake. Fill it in once and the system builds everything from it. Replay this any time from the Tour button up top.'},
      {v:'setup',el:'#tCal',up:'.fields',t:'Your daily numbers',b:'The system sets these from your current weight, your goal weight and how active you are. Calories and protein are the two that matter most. Carbs and fat adjust on their own.'},
      {v:'setup',el:'#freqPills',t:'How you like to eat',b:'Pick how many meals a day fits your real life, not your perfect week. Below it, tell the system your eating style, allergies and the foods you do not like.'},
      {v:'setup',el:'#custBtn',t:'Your favorite foods',b:'Tap the heart to pick the foods you love. The system builds your meals from them first, so your plan looks like food you actually want to eat.'},
      {v:'setup',el:'#buildBtn',t:'Build my meals',b:'Tap this and the system builds every meal to hit your numbers. Change anything in Setup later and just build again.'},
      {v:'meals',el:'#nav [data-v="meals"]',t:'My meals',b:'Your plan lives here. Tap any meal to swap it, pick a restaurant order, or type in something you already eat. New meals gives you a fresh set any time.'},
      {v:'groceries',el:'#nav [data-v="groceries"]',t:'Groceries',b:'One list for the whole week. Check off what you already have, then buy the rest. Meal prep shows you what to cook ahead.'},
      {v:'saved',el:'#nav [data-v="saved"]',t:'Saved',b:'Meals you love stay here for good. They show up as options when you swap a meal, so your favorites are never more than a tap away.'},
      {v:'tools',el:'#secs [data-sec="tools"]',t:'Meal Builder',b:'Need one meal fast? Build a bowl, overnight oats or a yogurt bowl that fits your numbers.'},
      {t:'You are set',b:(o.built&&o.built())?'Start with My meals, then hit Groceries before your next shop. Questions? Bring them to a live call.':'Start in Setup, tap Build my meals, then hit Groceries before your next shop. Questions? Bring them to a live call.',end:1}
    ];
    if(!o.basic) return full;
    return [{t:'Welcome to your Meal Builder',b:'A quick tour so you know where everything lives. Replay it any time from the Tour button up top.'},
      {v:'tools',el:'#secs [data-sec="tools"]',t:'Meal Builder',b:'Build a bowl, overnight oats or a yogurt bowl that fits your numbers. Pick one, choose your foods, and the portions are done for you.'},
      {t:'You are set',b:'Build your first meal now. Questions? Bring them to a live call.',end:1}];
  }

  function init(o){
    var st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);
    var brand=document.querySelector('.brand .back');
    if(brand){ var b=document.createElement('button'); b.className='nsTourBtn'; b.type='button'; b.textContent='Tour';
      b.addEventListener('click',function(){ run(o); }); brand.parentNode.insertBefore(b,brand); }
    var seen=false; try{ seen=!!localStorage.getItem(KEY); }catch(e){}
    var force=/[?&]tour=1/.test(location.search);
    if(force || !seen) setTimeout(function(){ run(o); },600);
  }

  function run(o){
    var S=steps(o), i=0, back=o.current&&o.current();
    var old=document.getElementById('nsT'); if(old) old.remove();
    var root=document.createElement('div'); root.id='nsT';
    root.innerHTML='<div class="ring none"></div><div class="tip" role="dialog" aria-live="polite"></div>';
    document.body.appendChild(root);
    var ring=root.querySelector('.ring'), tip=root.querySelector('.tip');
    function done(){ try{ localStorage.setItem(KEY,'1'); }catch(e){} root.remove(); window.removeEventListener('resize',place); window.removeEventListener('scroll',place);
      if(o.show) o.show(o.built&&o.built()?(o.basic?'tools':'meals'):(o.basic?'tools':'setup')); }
    function target(s){ if(!s.el) return null; var e=document.querySelector(s.el); if(!e) return null;
      if(s.up){ var u=e.closest(s.up); if(u) e=u; } return (e.offsetParent!==null||e.getClientRects().length)?e:null; }
    function place(){
      var s=S[i], e=target(s);
      if(!e){ ring.className='ring none'; ring.removeAttribute('style'); tip.style.top='auto'; tip.style.bottom='auto';
        tip.style.top=Math.max(80,(innerHeight-tip.offsetHeight)/2)+'px'; return; }
      var r=e.getBoundingClientRect(), pad=6;
      ring.className='ring'; ring.style.left=(r.left-pad)+'px'; ring.style.top=(r.top-pad)+'px';
      ring.style.width=(r.width+pad*2)+'px'; ring.style.height=(r.height+pad*2)+'px';
      var h=tip.offsetHeight, below=r.bottom+pad+12;
      if(below+h<innerHeight-8){ tip.style.top=below+'px'; }
      else if(r.top-pad-12-h>8){ tip.style.top=(r.top-pad-12-h)+'px'; }
      else { tip.style.top=Math.max(8,innerHeight-h-12)+'px'; }
    }
    function draw(){
      var s=S[i];
      if(s.v&&o.show) o.show(s.v);
      tip.innerHTML='<div class="step">'+(i+1)+' of '+S.length+'</div><h3>'+s.t+'</h3><p>'+s.b+'</p>'
        +'<div class="row">'+(s.end?'<span></span>':'<button class="skip" data-a="skip">Skip tour</button>')
        +'<div class="nx">'+(i>0?'<button class="bk" data-a="back">Back</button>':'')
        +'<button class="go" data-a="next">'+(s.end?'Let\u2019s go':(i===0?'Show me':'Next'))+'</button></div></div>';
      var e=target(s);
      /* keep the spotlight clear of the sticky header and above the card */
      if(e && !e.closest('.hd')){ var hd=document.querySelector('.hd'), top=(hd?hd.getBoundingClientRect().bottom:0)+16, r=e.getBoundingClientRect();
        if(r.top<top||r.bottom>innerHeight-260){ window.scrollTo(0,Math.max(0,scrollY+r.top-top)); } }
      requestAnimationFrame(function(){ requestAnimationFrame(place); }); setTimeout(place,450);
    }
    tip.addEventListener('click',function(ev){ var a=ev.target.closest('[data-a]'); if(!a) return; a=a.dataset.a;
      if(a==='skip') done(); else if(a==='back'){ if(i>0){i--;draw();} } else { if(i<S.length-1){i++;draw();} else done(); } });
    window.addEventListener('resize',place); window.addEventListener('scroll',place,{passive:true});
    draw();
  }
  window.NSTour={init:init, run:run};
})();
