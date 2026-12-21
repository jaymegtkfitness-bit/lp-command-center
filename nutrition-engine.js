/* Legacy Performance — shared nutrition engine (macro targets + meal-plan generation).
   ONE source of truth, loaded by BOTH the client dashboard (client.html) and the coach
   Command Center (index.html) so the math never drifts between them. Dependency-free:
   no DOM, no ID/M/WIZ globals — everything comes in as arguments. */

/* Derive the full macro set from a calorie + protein ANCHOR (protein holds, fat floors by sex,
   carbs take the remainder). This is the heart of the controllable system — hand it any calorie
   and protein number (formula default OR a coach/client override) and it fills in carbs + fat. */
function macrosFrom(cal, protein, sex){
  cal=Math.round(+cal); protein=Math.round(+protein);
  var rem=cal-protein*4;
  var floor=/^m/i.test(sex)?55:40;
  /* FAT = 25% of TOTAL calories (Jayme ruling 3, 2026-12-20). Matches the 90-Day Roadmap, so the book
     and the engine return the same grams. SUPERSEDES the 30%-of-post-protein-remainder split, which ran
     about 5 points leaner and disagreed with every worked example in the book. The essential-fat floor
     still holds (women 40 g / men 55 g): it only ever raises fat, never lowers it. Carbs take the rest. */
  var fat=Math.max(floor, Math.round(cal*0.25/9));
  var carbs=Math.max(0, Math.round((rem-fat*9)/4));
  return {calories:cal, protein:protein, carbs:carbs, fat:fat};
}

/* Estimated maintenance (TDEE) from a client's numbers — the "use maintenance" option's source. */
/* THE CALORIE RANGE (Jayme 2026-09-18). Everyone, men and women:
   upper limit  = IDEAL body weight x 15 (theoretical maintenance, "who you are called to be")
   fat-loss     = IDEAL body weight x 13
   Real maintenance sits somewhere between ideal x 15 and current x 15, depending on activity, food
   quality and more. We do not chase it. We start in the range, check in weekly, and the data adjusts.
   Steps are layered on top only for the speed estimates (goalTimeline). */
function maintMult(){ return 15; }
function maintRange(){ return 'your goal weight × 15'; }   /* Dec 14 2026 (Jayme): maintenance = goal weight x15 everywhere */
function computeTDEE(w){
  var g=+w.goalweight;
  if(!(g>0) && typeof estimateGoalWeight==='function') g=estimateGoalWeight(w);
  if(!(g>0)) g=+w.weight;
  return (g>0) ? Math.round(g*15) : 0;
}

/* Daily macro targets from a client's numbers + track (the formula DEFAULT, before any override).
   w = {goalweight, sex, weight, height, age, activity}; track = Lean|Strong|Sustain|Reverse Diet. */
/* Estimate a goal body weight from height + sex (Hamwi ideal body weight) when the member didn't
   enter one — so the nutrition math always has a number to work from. Coach/client can override. */
function estimateGoalWeight(w){
  var h=+w.height;   // inches
  if(isFinite(h) && h>0){
    var isF=/^f/i.test(w.sex||'');
    /* Men: Hamwi, 106 + 6 per inch over 5 ft (~BMI 23.5). Women: inches x 4 - 120 (Jayme's own rule,
       used to set Marnie's protein 2026-11-17), NOT Hamwi's 100 + 5, which lands BELOW BMI 22 at every
       height (5'5" = 125 lb) -- a lean-athlete weight, and leaner than the men's line at the same build.
       x4-120 lands near BMI 23, matching the men's formula. (Dec 21 2026.) */
    var lbs = isF ? (4*h - 120) : (106 + 6*(h-60));
    return Math.round(Math.max(90, lbs));
  }
  var cw=+w.weight; return (isFinite(cw) && cw>0) ? Math.round(cw) : null;   // last resort: current weight
}
/* ===== THE COEFFICIENT SCALE (calories = goal body weight x multiplier) =====
   LOCKED 2026-09-01. Max THREE phases per phase-name; you never need a fourth.
     15 = maintenance, the Sustain pivot. Up = build. Down = cut.
     10 = the UPPER threshold of needing a reverse diet. At or below it, you do not cut.
   Lean was 15/14/13/12 in CALCULATION_ENGINE.md; Jayme compressed it to 13/12/11 so the
   bottom of Lean lands one step above reverse territory. */
var PHASE_MULT={
  /* FALLBACKS ONLY for Lean and Sustain -- the real ladders come from leanLadder()/sustainLadder(),
     which read the member's own training answer. Jayme ruled 13/14/15 on 2026-12-20; the flat Lean x12
     of Dec 12 is RETIRED, and so is the flat x15 Sustain (ruling 6: maintenance must be activity-based). */
  "Lean":         [14,13,12],
  "Strong":       [15,16,17],
  "Sustain":      [15,15,15],
  "Long":         [15,15,15],      // legacy alias for Sustain
  "Reverse Diet": [10,12,13]       // a reverse CLIMBS
};
/* THE CALORIE LADDER, taught once (Jayme 2026-12-21): one scale from 10 to 17, 15 = maintenance at
   GOAL weight for someone training 3-4 days. Down to lose, up to build. Where a member opens is set by
   their training answer; where they end up is set by their own weekly average. */
var LEAN_OPEN={
  'none':       13,   // not lifting yet
  'light':      13,   // 1 to 2 days a week, on and off
  'cardio':     14,   // trains most days, just not with weights
  'consistent': 14,   // 3 to 4 days a week
  'serious':    15    // 5 or more days a week
};
/* Opening too HIGH self-corrects in two weeks (a flat fortnight drops them a rung); opening too LOW is
   the error the system never catches, because nothing in the loop moves a cutting member back up. */
var LEAN_OPEN_DEFAULT=14;
function leanOpen(w){
  var m=LEAN_OPEN[String((w&&w.training)||'').toLowerCase()];
  return isFinite(m)?m:LEAN_OPEN_DEFAULT;
}
function leanLadder(w){ var m=leanOpen(w); return [m, m-1, m-2]; }
/* Holding: the same activity line, plus ONE earned rung for a member who both TRAINS and is actually
   LEAN (judged against height-based IBW, never against a goal they chose -- a 200 lb man at 5'10" who
   names 200 as his goal is at goal weight and is not lean). Flat, not a ladder: maintenance has nowhere
   to step. Finishes Jayme's ruling 6 of 2026-12-20. */
function sustainLadder(w){
  var m=leanOpen(w), cw=+(w&&w.weight)||0, gw=+(w&&w.goalweight)||0;
  var tr=String((w&&w.training)||'').toLowerCase();
  var trains=(tr==='cardio'||tr==='consistent'||tr==='serious');
  var ibw=(typeof estimateGoalWeight==='function') ? (estimateGoalWeight(w)||0) : 0;
  var isLean=(ibw>0 && cw>0) ? (cw<=ibw+10) : (cw>0 && gw>0 && cw-gw<=5);
  if(trains && isLean) m=m+1;
  return [m,m,m];
}
/* PROTEIN = 1 g per lb of GOAL weight, or of CURRENT weight when there is less than 20 lb to lose
   (Jayme ruling 2, 2026-12-20 -- the roadmap's rule). The old per-phase 0.8/0.9 multipliers are
   RETIRED and kept only so old callers do not throw. */
var PROTEIN_BIG_LOSS_LB=20;
function proteinTarget(w){
  var gbw=+(w&&w.goalweight)||0, cw=+(w&&w.weight)||0;
  if(!(gbw>0) && typeof estimateGoalWeight==='function') gbw=estimateGoalWeight(w)||0;
  if(!(gbw>0) && !(cw>0)) return 0;
  if(!(cw>0))  return Math.round(gbw);
  if(!(gbw>0)) return Math.round(cw);
  return Math.round((cw-gbw>=PROTEIN_BIG_LOSS_LB) ? gbw : cw);
}
var PROTEIN_PER_LB={"Lean":1.0,"Sustain":1.0,"Long":1.0,"Strong":1.0,"Reverse Diet":1.0};
var REVERSE_THRESHOLD=10;
var REVERSE_STEP_PER_WEEK=100;     // Dec 20 2026 (Jayme ruling 7): climb +100 cal/day per week          // intake / goal weight at or under this = reverse territory

/* ===== TITRATION: the "no new low" rule (LOCKED 2026-09-01) =====
   You do NOT drop a phase on a schedule, and you do not drop it because one week looked flat.
   You drop it only when the scale has stopped setting new lows for long enough that it cannot
   be noise. The window depends on how often they actually weigh:
     weighing DAILY            -> 10 days with no new low
     weighing 3-4x PER WEEK    -> 14 days with no new low   (about the same number of data points)
   entries = [{date:'YYYY-MM-DD'|Date, weight:Number}], any order. */
var TITRATION_WINDOW={daily:10, weekly34:14};
function titrationRead(entries, cadence, asOf){
  var win=TITRATION_WINDOW[cadence]||TITRATION_WINDOW.weekly34;
  var pts=(entries||[]).map(function(e){
      return {t:new Date(e.date).getTime(), w:+e.weight};
    }).filter(function(p){ return isFinite(p.t)&&isFinite(p.w)&&p.w>0; })
      .sort(function(a,b){ return a.t-b.t; });
  if(pts.length<3) return {move:false, ready:false,
    note:"Not enough weigh-ins yet to read a trend. Keep logging."};
  var now=(asOf!=null)?new Date(asOf).getTime():pts[pts.length-1].t;
  var low=pts[0];
  pts.forEach(function(p){ if(p.w < low.w) low=p; });         // the lowest weight on record
  var days=Math.floor((now-low.t)/86400000);
  var expected=(cadence==='daily')?win:Math.ceil(win/7*3);     // rough weigh-ins the window should hold
  var inWindow=pts.filter(function(p){ return p.t>=now-win*86400000; }).length;
  if(inWindow < Math.max(3, Math.floor(expected*0.6)))
    return {move:false, ready:false, daysSinceLow:days,
      note:"Not enough weigh-ins inside the last "+win+" days to call it. Log a few more."};
  if(days>=win) return {move:true, ready:true, daysSinceLow:days, window:win, low:low.w,
    note:"No new low in "+days+" days. That is long enough that it is not noise. Time to titrate down one phase."};
  return {move:false, ready:true, daysSinceLow:days, window:win, low:low.w,
    note:"Your last new low was "+days+" day"+(days===1?"":"s")+" ago. We titrate at "+win+". Hold here."};
}
/* Step a phase number down (Lean/Sustain) or up (Strong/Reverse), capped at 3. */
function nextPhaseNum(track, phaseNum){
  return Math.min(3, Math.max(1, (Math.round(+phaseNum||1))+1));
}

/* Objective read on whether someone is already under-eating badly enough to need a reverse.
   Self-report ("the scale won't move") is a signal; this is the arithmetic version of it. */
function coefficientOf(calories, goalweight){
  var c=+calories, g=+goalweight;
  if(!isFinite(c)||!isFinite(g)||c<=0||g<=0) return null;
  return Math.round(c/g*10)/10;
}
function needsReverse(calories, goalweight){
  var k=coefficientOf(calories, goalweight);
  return (k!=null) && k<=REVERSE_THRESHOLD;
}

/* phaseNum is 1-3 and defaults to 1, so every existing caller keeps working. */
function computePFS(w, track, phaseNum){
  var gbw=+w.goalweight;
  if(!isFinite(gbw) || gbw<=0) gbw=estimateGoalWeight(w);   // auto-estimate from height/sex when not provided
  if(!isFinite(gbw) || gbw<=0) return null;                 // truly no data at all → caller shows the "build" prompt, never NaN
  var ladder = (track==='Lean')                    ? leanLadder(w)
             : (track==='Sustain'||track==='Long') ? sustainLadder(w)
             : (PHASE_MULT[track]||PHASE_MULT.Sustain);
  var n=Math.min(3, Math.max(1, Math.round(+phaseNum||1)));
  var mult=ladder[n-1];
  /* Dec 20 2026 (Jayme ruling 2): ONE protein rule everywhere -- 1 g per lb of goal weight, or of
     current weight when there is less than 20 lb to lose. Supersedes the per-phase 0.8/0.9 split and
     the Strong-only Hamwi base. */
  var base=macrosFrom(Math.round(gbw*mult), proteinTarget(w), w.sex);
  var tdee=computeTDEE(w);
  base.tdee=tdee; base.delta=base.calories-tdee;
  base.phase=track; base.phaseNum=n; base.multiplier=mult; base.goalweight=gbw;
  return base;
}

/* ===== THE SEASON PLAN — the three variables of deficit planning (added 2026-09-18) =====
   Every deficit is built from three things: THE WORK (lb to lose), THE TIMELINE (how long it
   honestly takes) and THE INTENSITY (how deep the deficit runs). The work is fixed, so timeline and
   intensity trade against each other. LP's rule: the intensity has a ceiling (Lean x12, one step to
   x11), so when the math does not fit, the TIMELINE moves, never the deficit.
   Rate = the method in legacy-nutrition-system CALCULATION_ENGINE s14, per phase:
     weekly lb = (TDEE - that phase's target + extraKcal) x 7 / 3500,  weeks = work / weekly lb
   clamped to the weekly-review band (nutrition-system-manager ADJUSTMENT_TREE): under 0.3 lb/wk is a
   stall, over 1.5 lb/wk is too fast and gets eased. extraKcal = extra daily burn (e.g. added steps).
   No single diet runs past DIET_PHASE_CAP_WKS (brand_engine 6.4b: 12-16 wk), so a bigger goal is
   split into Lean seasons with Sustain between. The LENGTH of those Sustain stretches is not locked,
   so this deliberately does not quote one. Always an estimate. */
var DIET_PHASE_CAP_WKS=16, LEAN_RATE_MIN=0.3, LEAN_RATE_MAX=1.5;
function seasonPlan(w, extraKcal, capWks){
  var cw=+w.weight, gw=+w.goalweight;
  if(!(cw>0)||!(gw>0)||gw>=cw) return null;
  var p1=computePFS(w,'Lean',1), p2=computePFS(w,'Lean',2);
  if(!p1||!p2||!(p1.tdee>0)) return null;
  var ex=+extraKcal||0, cap=+capWks||DIET_PHASE_CAP_WKS, work=cw-gw;
  var ceil1pct=(cw>0)? cw*0.01 : LEAN_RATE_MAX;
  var rate=function(p){ var r=(p.tdee-p.calories+ex)*7/3500;
    /* Same 1%-a-week ceiling as GOAL_PACE. LEAN_RATE_MAX stays only as the fallback when weight is
       unknown; as the ceiling it was still clamping a 240 lb member to 1.5 lb a week. */
    return Math.round(Math.min(ceil1pct,Math.max(LEAN_RATE_MIN,r))*100)/100; };
  var r1=rate(p1), r2=Math.max(rate(p2),r1);
  var slow=Math.ceil(work/r1), fast=Math.ceil(work/r2);
  return {work:Math.round(work), rate1:r1, rate2:r2, weeksLo:fast, weeksHi:slow, capWks:cap,
          seasonsLo:Math.max(1,Math.ceil(fast/cap)), seasonsHi:Math.max(1,Math.ceil(slow/cap)),
          leanMult:[p1.multiplier,p2.multiplier], cal1:p1.calories, cal2:p2.calories};
}

/* ===== MEAL FREQUENCY (LOCKED 2026-09-01) =====
   The ladder, in order. "2 + shake" is the MINIMUM anyone runs. "4" is the upper threshold.
   The shake is a real slot with its own protein, reserved out of the day BEFORE the meals are
   split, so a member on 2 + shake gets two properly sized meals instead of three small ones. */
var MEAL_FREQUENCY={
  "2 + shake":{meals:2, shake:true,  label:"2 meals + a protein shake"},
  "3":        {meals:3, shake:false, label:"3 meals"},
  "3 + shake":{meals:3, shake:true,  label:"3 meals + a protein shake"},
  "4":        {meals:4, shake:false, label:"4 meals"}
};
var FREQUENCY_ORDER=["2 + shake","3","3 + shake","4"];
var SHAKE_PROTEIN_DEFAULT=30;                 // grams. Selectable 25/30/40/50; 30 = one heaping scoop.
function shakeCalories(grams){ return Math.round((+grams||SHAKE_PROTEIN_DEFAULT)*4.5); }
function freqOf(frequency){ return MEAL_FREQUENCY[frequency]||MEAL_FREQUENCY["3"]; }
/* Kept for callers that only need the meal count. Now frequency-aware; still defaults to 3. */
function mealsPerDay(frequency){ return freqOf(frequency).meals; }

/* Split a day's targets into per-meal numbers, reserving the shake FIRST.
   Returns {frequency, meals, shake:{protein,calories}|null, perMeal:{...}, names:[...]}.
   This is the ONE place per-meal math happens — Power Food System, the meal plan generator,
   the Complete Nutrition System and the light dashboard all call it. */
/* names: optional override, so a two-meal day can be Breakfast and Dinner rather than Lunch and
   Dinner. The name drives the slot kind too, so a Breakfast slot gets breakfast food and recipes. */
function mealSplit(targets, frequency, shakeGrams, shakeCal, names){
  var f=freqOf(frequency), t=targets||{};
  var sg=f.shake ? (+shakeGrams||SHAKE_PROTEIN_DEFAULT) : 0;
  var sc=f.shake ? ((isFinite(+shakeCal)&&+shakeCal>0) ? Math.round(+shakeCal) : shakeCalories(sg)) : 0;
  var cal=Math.max(0,(+t.calories||0)-sc);
  var pro=Math.max(0,(+t.protein||0)-sg);
  var m=f.meals;
  var def=(m===2)?["Lunch","Dinner"]
         :(m===3)?["Breakfast","Lunch","Dinner"]
                 :["Breakfast","Lunch","Dinner","Meal 4"];
  names=(Array.isArray(names) && names.length===m) ? names.slice() : def;
  return {
    frequency:(MEAL_FREQUENCY[frequency]?frequency:"3"), label:f.label, meals:m, names:names,
    shake: f.shake ? {protein:sg, calories:sc} : null,
    perMeal:{
      calories:Math.round(cal/m), protein:Math.round(pro/m),
      carbs:Math.round((+t.carbs||0)/m), fat:Math.round((+t.fat||0)/m)
    }
  };
}

/* ===== POWER FOOD SYSTEM deliverable: meal TEMPLATES =====
   The shape of each meal and its targets, with NO specific foods named. The member fills them
   from the tiered lists themselves. This is what the light dashboard shows.
   generateMealPlan() below — specific foods, portioned — is the Complete Nutrition System layer.
   Same engine, two deliverables. That difference IS the product ladder. */
var MEAL_BUILD_ORDER=[
  "Protein first. Start the plate with it.",
  "Add a smart carb, about a fist.",
  "Pile on vegetables, a mountain. Eat freely.",
  "Add fat with intention, about a thumb.",
  "Ask: does this give me something, or just fill space?"
];
function mealTemplates(targets, frequency, shakeGrams){
  var s=mealSplit(targets, frequency, shakeGrams);
  var out=s.names.map(function(n){
    return {name:n, calories:s.perMeal.calories, protein:s.perMeal.protein,
            carbs:s.perMeal.carbs, fat:s.perMeal.fat, build:MEAL_BUILD_ORDER};
  });
  if(s.shake) out.push({name:"Protein shake", calories:s.shake.calories, protein:s.shake.protein,
                        carbs:0, fat:0, build:["Whenever it fits your day. It is a tool, not a meal."]});
  return {frequency:s.frequency, label:s.label, meals:out, buildOrder:MEAL_BUILD_ORDER};
}

/* Fruit & veg target scales with calories, by phase: more volume on a cut, less needed on a bulk.
   grams per 1,000 kcal. Sustain @2,000 cal = 800g (the anchor). */
var PRODUCE_RATE = {"Lean":500, "Sustain":400, "Long":400, "Strong":300, "Reverse Diet":400};
function produceTarget(calories, track){
  var rate = PRODUCE_RATE[track] || 400;
  return Math.round((+calories/1000)*rate/50)*50;   // nearest 50g
}

/* 4-2-1 weekly cycling — same weekly total, redistributed: 4 moderate days, 2 low, 1 high.
   Protein holds every day; the flex lives in carbs & fat. Low = 80% of target, High = 140% (2 low + 1 high = balanced). */
function fourTwoOne(cal, protein, sex){
  return [
    {label:"Moderate", days:4, macros:macrosFrom(Math.round(cal), protein, sex)},
    {label:"Low",      days:2, macros:macrosFrom(Math.round(cal*0.8), protein, sex)},
    {label:"High",     days:1, macros:macrosFrom(Math.round(cal*1.4), protein, sex)}
  ];
}
/* 4-2-1 weekly schedule = 7 entries Mon..Sun, each 'mod'|'low'|'high'. Recommended default (Jayme
   2026-09-30, anti-compensation): the two LOW days on Mon + Thu, the HIGH day on Sat (Fri is the
   easy alternative). A saved schedule overrides it. */
var FTO_MULT={mod:1, low:0.8, high:1.4};
var FTO_DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
var FTO_TYPEL={mod:'Moderate', low:'Low', high:'High'};
function sched421(s){
  var def=['low','mod','mod','low','mod','high','mod'];   // Mon,Tue,Wed,Thu,Fri,Sat,Sun
  if(Array.isArray(s) && s.length===7) return s.map(function(x){ return (x==='low'||x==='high')?x:'mod'; });
  return def;
}
/* One fruit serving (~22g carbs) for the produce-lead 4-2-1 meal shape. */
function fruitServing(Fr, seed){
  if(!Fr || !Fr.length) return null;
  var f=Fr[seed % Fr.length];
  var u=unitsFor(f, 22); if(!(u>0)) u=1;
  var mm=macrosOf(f, u);
  return {item:fmtQty(f, null, u), cal:Math.round(mm.kcal), carbs:Math.round(mm.c),
    part:{n:f.n, units:mm.units, fruit:true}};
}

/* Reverse Diet start — anchor on what they're ACTUALLY eating (recent avg calories), not the generic
   formula, then climb. avgCal = their recent weekly average calories (null if not logged yet). */
function reverseStart(avgCal, goalweight){
  if(avgCal!=null && +avgCal>0) return Math.round(+avgCal)+100;   // Phase 1 = current intake + a small step up
  return Math.round((+goalweight)*11);                            // no data yet → conservative reverse floor
}

/* Reverse Diet weekly read: given this week's + last week's calories and the 2-week weight change,
   decide whether to climb. Returns {move, note}. Protein-first until the protein target is met. */
function reverseRead(thisCal, lastCal, weightDelta, hitProtein){
  var ate_more = (lastCal!=null && thisCal!=null && thisCal > lastCal + 25);
  var held = (weightDelta==null) ? true : Math.abs(weightDelta) < 0.6;   // ~flat = held
  if(thisCal==null) return {move:false, note:"Log this week's average calories so we can read your reverse."};
  if(held){
    var src = hitProtein ? "Add the next ~100 from carbs & fat." : "Put the next ~100 into PROTEIN first — keep climbing protein until you consistently hit your target, then move extra into carbs & fat.";
    return {move:true, dir:"up", note:"Weight held"+(ate_more?" while you ate more":"")+" — your metabolism is absorbing it. Step up ~100 calories. "+src};
  }
  if(weightDelta!=null && weightDelta > 0.6) return {move:false, note:"Weight ticked up — hold here a week and let it settle before the next step."};
  return {move:false, note:"Hold this week — we step up only when the scale holds steady."};
}

/* ===== MAINTENANCE FIRST — the first 30 days (Jayme 2026-10-17; legacy-coach/references/maintenance-first.md)
   Everyone starts at GOAL-WEIGHT MAINTENANCE for month one: the job is skills (tracking, protein,
   steps, sleep, the check-in), not a number. The target is goal weight x 15 (Dec 14 2026; was 13/14/15
   by pounds to lose); the climb is anchored on the MEASURED tracking-week average (never the recall) and steps
   ~1 multiplier/week up to that target. SUPERSEDES reverseStart/reverseRead for the first-30-days path.
   No separate deficit before the Assign call. ===== */
/* Dec 20 2026 (Jayme ruling 6): "get rid of the gw x15 as maintenance idea. it needs to be activity
   based like it is in the roadmap." A flat x15 handed a sedentary member several hundred calories over
   their real maintenance. The third argument is the member record, so the activity line can be read;
   it is optional, so every older two-argument caller still works. */
function monthOneMult(currentWeight, goalWeight, w){
  return (typeof leanOpen==='function') ? leanOpen(w) : (typeof LEAN_OPEN_DEFAULT!=='undefined' ? LEAN_OPEN_DEFAULT : 14);
}
function monthOneTarget(currentWeight, goalWeight, w){
  return Math.round((+goalWeight||0)*monthOneMult(currentWeight, goalWeight, w));
}
/* Start of the month-one climb, anchored on the MEASURED week (null before it's logged → deliver
   goal-weight maintenance). Below gw x12 (incl. the low-intake group) → start x12; measured between
   x12 and target → start where she is; at/above target → hold at goal-weight maintenance. */
function monthOneStart(measuredAvg, currentWeight, goalWeight, w){
  var gw=+goalWeight||0, target=monthOneTarget(currentWeight, goalWeight, w);
  var floor=Math.round(gw*Math.max(10, monthOneMult(currentWeight, goalWeight, w)-2));
  var m=(measuredAvg!=null && +measuredAvg>0)?Math.round(+measuredAvg):null;
  if(m==null) return target;
  if(m<floor)  return floor;
  if(m<target) return m;
  return target;
}
/* Weekly month-one read: climb ~1 multiplier (≈ gw calories) per week toward goal-weight maintenance.
   Pause a step ONLY if weight is >3 lb above the tracking-week average AND still rising across 2 check-ins. */
function monthOneRead(thisCal, currentWeight, goalWeight, lbsAboveTrackingAvg, risingTwoCheckins, w){
  var gw=+goalWeight||0, target=monthOneTarget(currentWeight, goalWeight, w);
  var cur=(thisCal!=null && +thisCal>0)?Math.round(+thisCal):null;
  if(cur==null) return {move:false, note:"Log this week's average calories so we can read your climb."};
  if(cur>=target) return {move:false, dir:"hold", note:"You're at your goal-weight maintenance. Hold here and dial in food quality — the first deficit comes after your Assign call."};
  if(lbsAboveTrackingAvg!=null && lbsAboveTrackingAvg>3 && risingTwoCheckins){
    return {move:false, dir:"pause", note:"Weight is more than 3 lb above your tracking-week average and still climbing — hold this step one more week and let it settle."};
  }
  /* Dec 20 2026 (Jayme ruling 7): the climb is +100 calories a DAY each week, not a whole multiplier
     (which was ~gw calories, so 150-200 a day for most members and far too big a jump). */
  var next=Math.min(target, cur+REVERSE_STEP_PER_WEEK);
  return {move:true, dir:"up", next:next, note:"Step up to about "+next+" — roughly one more multiplier toward your goal-weight maintenance. Expect 1–3 lb of water the first week; that's fuel landing, not fat."};
}
/* Maintenance-first STARTING macros for a member the coach hasn't assigned a real phase to yet.
   Calories = goal-weight maintenance (monthOneTarget, by pounds to lose from CURRENT weight); protein =
   the Lean floor (1 g/lb goal). At onboarding there's no measured week, so the start IS the target —
   the climb (monthOneStart/monthOneRead) only applies once a measured week exists. Returns macros shaped
   like computePFS so callers can swap it in. Current weight missing → treated as at goal (x15, the safe,
   higher side for month one). */
function monthOneAnchor(w){
  var gbw=+w.goalweight;
  if(!(gbw>0) && typeof estimateGoalWeight==='function') gbw=estimateGoalWeight(w);
  if(!(gbw>0)) return null;
  var cw=+w.weight; if(!(cw>0)) cw=gbw;

  var base=macrosFrom(monthOneTarget(cw,gbw,w), proteinTarget(w), w.sex);
  base.tdee=computeTDEE(w); base.delta=base.calories-base.tdee;
  base.phase="Maintenance"; base.monthOne=true; base.multiplier=monthOneMult(cw,gbw,w); base.goalweight=gbw;
  return base;
}

/* ===== LIMITER LADDER (weekly check-in) — walk the member's phase ladder top→bottom; the FIRST lever
   that misses its bar is her one focus. Check-in #1 is always consistency. Month one uses the Reverse
   ladder (building the floor + the skills). Bars per handoff 2026-10-17 §2c. ===== */
var LIMITER_LADDER={
  Lean:   ["consistency","protein","calories","training","steps"],
  Strong: ["training","protein","calories","consistency","steps"],
  Sustain:["protein","calories","steps","training","consistency"],
  Reverse:["protein","calories","training","consistency","steps"]
};
LIMITER_LADDER.MonthOne=LIMITER_LADDER.Reverse;
/* m = {consistencyPct, proteinAvg, proteinTarget, proteinDaysHit, calAvg, calTarget, phaseForCal,
        stepsAvg, stepsTarget, sessionsDone, sessionsPlanned}. checkinNum is 1-based. */
function limiterOf(phase, m, checkinNum){
  if(checkinNum===1) return "consistency";                     // check-in #1 = HOLD, limiter = consistency
  var ladder=LIMITER_LADDER[phase]||LIMITER_LADDER.Lean, x=m||{};
  function miss(lever){
    if(lever==="consistency") return x.consistencyPct!=null && x.consistencyPct<85;
    if(lever==="protein")     return !((x.proteinAvg!=null && x.proteinTarget!=null && x.proteinAvg>=x.proteinTarget) && (x.proteinDaysHit==null || x.proteinDaysHit>=6));
    if(lever==="calories"){
      if(x.calAvg==null || x.calTarget==null) return false;
      var hi=x.calAvg>x.calTarget*1.10, lo=x.calAvg<x.calTarget*0.90, ph=x.phaseForCal||phase;
      if(ph==="Lean") return hi;                               // Lean miss = over
      if(ph==="Reverse"||ph==="Strong"||ph==="MonthOne") return lo;   // these miss = under
      return hi||lo;                                           // Sustain = either direction
    }
    if(lever==="training") return x.sessionsDone!=null && x.sessionsDone<Math.max(2, x.sessionsPlanned||2);  // floor 2/week
    if(lever==="steps")    return x.stepsAvg!=null && x.stepsTarget!=null && x.stepsAvg<x.stepsTarget;
    return false;
  }
  for(var i=0;i<ladder.length;i++){ if(miss(ladder[i])) return ladder[i]; }
  return null;                                                 // everything on target
}

/* n  = name
   g  = grams of the ANCHOR macro per unit (kept so every existing caller still works)
   p / c / f = grams of protein / carbs / fat per unit      kcal = calories per unit
   u  = the unit word
   max= most of this food that belongs in ONE meal (the cap that stops "5 cups Greek yogurt")
   slot= am (breakfast) | pm (lunch/dinner) | any
   t  = POWER FOOD SYSTEM TIER. 1 = leanest and most satiating -> 4 = fattiest.
        Plans are BUILT on tier 1. The free Power Food System is what teaches a member how to
        swap in tier 2 and 3 and adjust their own portions for it.
   k  = kind, for eating-style filters: meat | fish | shellfish | dairy | egg | plant
   sub= extra style tag: redmeat | pork
   a  = allergen keys this food carries

   FULL MACROS ADDED 2026-09-01. The engine used to know only a food's anchor macro, so a meal's
   calories were inferred as protein*4 + carbs*4 + fat*9 and undercounted every time (chicken
   carries fat, oats carry protein). Now calories are summed from real per-unit values.
   DISPLAY RULE (Jayme, locked): a member is shown the ANCHOR MACRO + CALORIES only. The other
   macros exist so the maths is honest, not so the client has to read them. */
var FOOD_DB={
  protein:[
    /* Tier 1 - the leanest, the ones every plan is built from */
    {n:"chicken breast",g:8.8,p:8.8,c:0,f:1,kcal:47,u:"oz",max:10,slot:"pm",t:1,k:"meat",src:"USDA FDC 171477 \u00b7 1 oz cooked"},
    {n:"turkey breast",g:8.5,p:8.5,c:0,f:0.6,kcal:42,u:"oz",max:10,slot:"any",t:1,k:"meat",src:"USDA FDC 171496 \u00b7 1 oz cooked"},
    {n:"93% ground turkey",g:7.7,p:7.7,c:0,f:3.3,kcal:60,u:"oz",max:8,slot:"pm",t:1,k:"meat",src:"USDA FDC 172851 \u00b7 1 oz cooked crumbles"},
    {n:"white fish (cod or tilapia)",g:6.9,p:6.9,c:0,f:0.5,kcal:33,u:"oz",max:10,slot:"pm",t:1,k:"fish",a:["fish"],src:"USDA FDC 171956+175177 \u00b7 1 oz cooked (avg cod/tilapia)"},
    {n:"canned tuna",g:5.4,p:5.4,c:0,f:0.3,kcal:26,u:"oz",max:8,slot:"pm",t:1,k:"fish",a:["fish"],src:"USDA FDC 334194 \u00b7 1 oz drained"},
    {n:"shrimp",g:6.8,p:6.8,c:0.1,f:0.1,kcal:28,u:"oz",max:10,slot:"pm",t:1,k:"shellfish",a:["shellfish"],src:"USDA FDC 175180 \u00b7 1 oz cooked"},
    {n:"egg whites",g:3.6,p:3.6,c:0.2,f:0.1,kcal:17,u:"",whole:true,max:8,slot:"any",t:1,k:"egg",a:["egg"],src:"USDA FDC 172183 \u00b7 1 large white"},
    {n:"nonfat Greek yogurt",g:23.4,p:23.4,c:8.3,f:0.8,kcal:138,u:"cup",frac:true,max:1.5,slot:"am",t:1,k:"dairy",a:["dairy"],src:"USDA FDC 330137 \u00b7 1 cup"},
    {n:"low-fat cottage cheese",g:28,p:28,c:6.1,f:2.3,kcal:163,u:"cup",frac:true,max:1.5,slot:"any",t:1,k:"dairy",a:["dairy"],src:"USDA FDC 173417 \u00b7 1 cup"},
    {n:"whey protein powder",g:24,p:24,c:3,f:1.5,kcal:120,u:"scoop",whole:true,max:2,slot:"am",t:1,k:"dairy",a:["dairy"],src:"Label: Optimum Nutrition Gold Standard 100% Whey, 1 scoop (30.4g), optimumnutrition.com"},
    {n:"plant protein powder",g:21,p:21,c:15,f:4,kcal:150,u:"serving",whole:true,max:2,slot:"am",t:1,k:"plant",src:"Label: Orgain Organic Protein, 1 serving = 2 scoops (46g), orgain.com; varies by brand"},
    {n:"96% ground beef",g:8.3,p:8.3,c:0.0,f:2.2,kcal:55,u:"oz",max:8,slot:"pm",t:1,k:"meat",sub:"redmeat",src:"USDA FDC 174028 \u00b7 1 oz cooked crumbles (USDA's leanest record is 95/5)"},
    {n:"eye of round steak",g:8.5,p:8.5,c:0.0,f:1.1,kcal:46,u:"oz",max:9,slot:"pm",t:1,k:"meat",sub:"redmeat",src:"USDA FDC 170633 \u00b7 1 oz cooked, lean only"},
    {n:"deli turkey",g:4.2,p:4.2,c:0.6,f:1.1,kcal:30,u:"oz",max:8,slot:"any",t:1,k:"meat",src:"USDA FDC 172941 \u00b7 1 oz sliced, prepackaged"},
    /* Tier 2 - good, watch the portion */
    {n:"salmon",g:6.3,p:6.3,c:0,f:3.5,kcal:58,u:"oz",max:8,slot:"pm",t:2,k:"fish",a:["fish"],src:"USDA FDC 175168 \u00b7 1 oz cooked, farmed Atlantic"},
    {n:"sirloin steak",g:8.7,p:8.7,c:0,f:1.6,kcal:52,u:"oz",max:9,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 168634 \u00b7 1 oz cooked, lean only"},
    {n:"93% ground beef",g:8.2,p:8.2,c:0,f:2.7,kcal:59,u:"oz",max:8,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 174755 \u00b7 1 oz cooked crumbles"},
    {n:"chicken thighs",g:7,p:7,c:0,f:2.3,kcal:51,u:"oz",max:8,slot:"pm",t:2,k:"meat",src:"USDA FDC 172388 \u00b7 1 oz cooked, meat only"},
    {n:"pork tenderloin",g:7.4,p:7.4,c:0,f:1,kcal:40,u:"oz",max:8,slot:"pm",t:2,k:"meat",sub:"pork",src:"USDA FDC 168250 \u00b7 1 oz cooked, lean only"},
    {n:"whole eggs",g:6.3,p:6.3,c:0.4,f:4.8,kcal:72,u:"",whole:true,max:4,slot:"any",t:2,k:"egg",a:["egg"],src:"USDA FDC 171287 \u00b7 1 large"},
    {n:"extra-firm tofu",g:4.9,p:4.9,c:0.8,f:2.5,kcal:41,u:"oz",max:8,slot:"any",t:2,k:"plant",a:["soy"],src:"USDA FDC 172475 \u00b7 1 oz"},
    {n:"tempeh",g:5.6,p:5.6,c:2.2,f:3.2,kcal:55,u:"oz",max:6,slot:"pm",t:2,k:"plant",a:["soy"],src:"USDA FDC 172467 \u00b7 1 oz cooked"},
    {n:"seitan",g:9,p:9,c:2.5,f:0.3,kcal:45,u:"oz",max:6,slot:"pm",t:2,k:"plant",a:["gluten"],src:"Label: Upton's Naturals Traditional Seitan, 2 oz (57g) = 90 kcal / 18g P, uptonsnaturals.com"},
    {n:"edamame",g:18.5,p:18.5,c:13.8,f:8.1,kcal:188,u:"cup",frac:true,max:1.5,slot:"pm",t:2,k:"plant",a:["soy"],src:"USDA FDC 168411 \u00b7 1 cup shelled, prepared"},
    {n:"90% ground beef",g:8.1,p:8.1,c:0.0,f:3.4,kcal:65,u:"oz",max:8,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 171794 \u00b7 1 oz cooked crumbles"},
    {n:"flank steak",g:7.9,p:7.9,c:0.0,f:2.1,kcal:53,u:"oz",max:9,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 174774 \u00b7 1 oz cooked, lean only"},
    {n:"filet mignon",g:8.2,p:8.2,c:0.0,f:2.2,kcal:55,u:"oz",max:9,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 174043 \u00b7 1 oz cooked tenderloin, lean only"},
    {n:"NY strip steak",g:8.3,p:8.3,c:0.0,f:2.0,kcal:54,u:"oz",max:9,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 171813 \u00b7 1 oz cooked top loin, lean only"},
    {n:"ground bison",g:7.2,p:7.2,c:0.0,f:2.4,kcal:51,u:"oz",max:8,slot:"pm",t:2,k:"meat",sub:"redmeat",src:"USDA FDC 173847 \u00b7 1 oz cooked"},
    {n:"ground chicken",g:6.6,p:6.6,c:0.0,f:3.1,kcal:54,u:"oz",max:8,slot:"pm",t:2,k:"meat",src:"USDA FDC 171117 \u00b7 1 oz cooked crumbles"},
    {n:"pork chop",g:8.5,p:8.5,c:0.0,f:1.3,kcal:46,u:"oz",max:8,slot:"pm",t:2,k:"meat",sub:"pork",src:"USDA FDC 168285 \u00b7 1 oz cooked boneless center loin, lean only"},
    {n:"canned chicken",g:6.2,p:6.2,c:0.0,f:2.3,kcal:47,u:"oz",max:8,slot:"pm",t:2,k:"meat",src:"USDA FDC 171099 \u00b7 1 oz drained"},
    {n:"2% Greek yogurt",g:22.5,p:22.5,c:8.9,f:4.3,kcal:166,u:"cup",frac:true,max:1.5,slot:"am",t:2,k:"dairy",a:["dairy"],src:"USDA FDC 170903 \u00b7 1 cup (227 g), plain lowfat"},
    /* Tier 3 - higher-fat cuts, offset with leaner carbs and fats */
    {n:"ribeye",g:6.8,p:6.8,c:0,f:6,kcal:81,u:"oz",max:8,slot:"pm",t:3,k:"meat",sub:"redmeat",src:"USDA FDC 172165 \u00b7 1 oz cooked, lean and fat"},
    {n:"80/20 ground beef",g:7.7,p:7.7,c:0,f:4.9,kcal:77,u:"oz",max:6,slot:"pm",t:3,k:"meat",sub:"redmeat",src:"USDA FDC 171799 \u00b7 1 oz cooked crumbles"},
    {n:"beef jerky",g:9.4,p:9.4,c:3.1,f:7.3,kcal:116,u:"oz",max:3,slot:"any",t:3,k:"meat",sub:"redmeat",src:"USDA FDC 167536 \u00b7 1 oz"}],
  carb:[
    /* Tier 1 */
    {n:"potatoes",g:31.2,p:2.7,c:31.2,f:0.2,kcal:134,u:"cup",frac:true,max:2,slot:"pm",t:1,k:"plant",src:"USDA FDC 170440 \u00b7 1 cup boiled"},
    {n:"sweet potato",g:41.4,p:4,c:41.4,f:0.3,kcal:180,u:"cup",frac:true,max:2,slot:"pm",t:1,k:"plant",src:"USDA FDC 168483 \u00b7 1 cup baked"},
    {n:"oats",g:54.8,p:10.7,c:54.8,f:5.3,kcal:307,u:"cup dry",frac:true,max:1,slot:"am",t:1,k:"plant",a:["gluten"],src:"USDA FDC 173904 \u00b7 1 cup dry rolled"},
    {n:"lentils",g:39.9,p:17.9,c:39.9,f:0.8,kcal:230,u:"cup",frac:true,max:1.5,slot:"pm",t:1,k:"plant",src:"USDA FDC 172421 \u00b7 1 cup cooked"},
    {n:"black beans",g:40.8,p:15.2,c:40.8,f:0.9,kcal:227,u:"cup",frac:true,max:1.5,slot:"pm",t:1,k:"plant",src:"USDA FDC 173735 \u00b7 1 cup cooked"},
    {n:"chickpeas",g:45,p:14.5,c:45,f:4.2,kcal:269,u:"cup",frac:true,max:1.5,slot:"pm",t:1,k:"plant",src:"USDA FDC 173757 \u00b7 1 cup cooked"},
    {n:"green peas",g:22.8,p:8.2,c:22.8,f:0.4,kcal:125,u:"cup",frac:true,max:2,slot:"pm",t:1,k:"plant",src:"USDA FDC 170017 \u00b7 1 cup cooked"},
    {n:"butternut squash",g:21.5,p:1.8,c:21.5,f:0.2,kcal:82,u:"cup",frac:true,max:2,slot:"pm",t:1,k:"plant",src:"USDA FDC 169296 \u00b7 1 cup cubes baked"},
    {n:"corn",g:31.3,p:5.1,c:31.3,f:2.2,kcal:143,u:"cup",frac:true,max:1.5,slot:"pm",t:1,k:"plant",a:["corn"],src:"USDA FDC 169999 \u00b7 1 cup cooked kernels"},
    {n:"pinto beans",g:44.8,p:15.4,c:44.8,f:1.2,kcal:245,u:"cup",frac:true,max:1.5,slot:"pm",t:1,k:"plant",src:"USDA FDC 175200 \u00b7 1 cup cooked"},
    {n:"kidney beans",g:40.4,p:15.4,c:40.4,f:0.9,kcal:225,u:"cup",frac:true,max:1.5,slot:"pm",t:1,k:"plant",src:"USDA FDC 175194 \u00b7 1 cup cooked"},
    {n:"barley",g:44.3,p:3.6,c:44.3,f:0.6,kcal:193,u:"cup",frac:true,max:2,slot:"pm",t:1,k:"plant",a:["gluten"],src:"USDA FDC 170285 \u00b7 1 cup cooked, pearled"},
    {n:"popcorn",g:6.2,p:1.0,c:6.2,f:0.4,kcal:31,u:"cup",frac:true,max:4,slot:"any",t:1,k:"plant",a:["corn"],src:"USDA FDC 167959 \u00b7 1 cup air-popped"},
    /* Tier 2 */
    {n:"white rice",g:44.5,p:4.3,c:44.5,f:0.4,kcal:205,u:"cup",frac:true,max:2,slot:"pm",t:2,k:"plant",src:"USDA FDC 168878 \u00b7 1 cup cooked"},
    {n:"brown rice",g:51.7,p:5.5,c:51.7,f:2,kcal:248,u:"cup",frac:true,max:2,slot:"pm",t:2,k:"plant",src:"USDA FDC 169704 \u00b7 1 cup cooked"},
    {n:"quinoa",g:39.4,p:8.1,c:39.4,f:3.6,kcal:222,u:"cup",frac:true,max:2,slot:"pm",t:2,k:"plant",src:"USDA FDC 168917 \u00b7 1 cup cooked"},
    {n:"sourdough",g:22.3,p:4.6,c:22.3,f:1,kcal:117,u:"slice",whole:true,max:3,slot:"any",t:2,k:"plant",a:["gluten"],src:"USDA FDC 172675 \u00b7 1 sandwich slice (43g)"},
    {n:"whole-wheat pasta",g:42.1,p:8.4,c:42.1,f:2.4,kcal:209,u:"cup",frac:true,max:2,slot:"pm",t:2,k:"plant",a:["gluten"],src:"USDA FDC 168910 \u00b7 1 cup cooked"},
    {n:"corn tortilla",g:10.7,p:1.4,c:10.7,f:0.7,kcal:52,u:"tortilla",whole:true,max:4,slot:"any",t:2,k:"plant",a:["corn"],src:"USDA FDC 175036 \u00b7 1 tortilla"},
    {n:"whole-wheat bread",g:13.7,p:4.0,c:13.7,f:1.1,kcal:81,u:"slice",whole:true,max:3,slot:"any",t:2,k:"plant",a:["gluten"],src:"USDA FDC 172688 \u00b7 1 slice"},
    {n:"English muffin",g:28.6,p:4.0,c:28.6,f:1.0,kcal:140,u:"",whole:true,max:2,slot:"am",t:2,k:"plant",a:["gluten"],src:"USDA FDC 174093 \u00b7 1 muffin, whole grain white"},
    {n:"rice cakes",g:7.3,p:0.7,c:7.3,f:0.3,kcal:35,u:"cake",whole:true,max:4,slot:"any",t:2,k:"plant",src:"USDA FDC 170250 \u00b7 1 cake, brown rice"},
    {n:"cream of rice",g:28.1,p:2.2,c:28.1,f:0.2,kcal:127,u:"cup",frac:true,max:2,slot:"am",t:2,k:"plant",src:"USDA FDC 173914 \u00b7 1 cup cooked"},
    {n:"couscous",g:36.4,p:6.0,c:36.4,f:0.3,kcal:176,u:"cup",frac:true,max:2,slot:"pm",t:2,k:"plant",a:["gluten"],src:"USDA FDC 169700 \u00b7 1 cup cooked"},
    /* Tier 3 */
    {n:"white pasta",g:43.2,p:8.1,c:43.2,f:1.3,kcal:221,u:"cup",frac:true,max:2,slot:"pm",t:3,k:"plant",a:["gluten"],src:"USDA FDC 169737 \u00b7 1 cup cooked"},
    {n:"bagel",g:55,p:11.1,c:55,f:1.4,kcal:277,u:"",whole:true,max:1,slot:"am",t:3,k:"plant",a:["gluten"],src:"USDA FDC 174899 \u00b7 1 medium"},
    {n:"flour tortilla",g:24.2,p:3.9,c:24.2,f:3.7,kcal:146,u:"tortilla",whole:true,max:2,slot:"any",t:3,k:"plant",a:["gluten"],src:"USDA FDC 167535 \u00b7 1 tortilla"},
    {n:"granola",g:65.8,p:16.7,c:65.8,f:29.6,kcal:597,u:"cup",frac:true,max:0.5,slot:"am",t:3,k:"plant",a:["gluten","nut"],src:"USDA FDC 171646 \u00b7 1 cup"}],
  fat:[
    /* Tier 1 */
    {n:"avocado",g:21,p:2.7,c:11.8,f:21,kcal:227,u:"",frac:true,max:1,slot:"any",t:1,k:"plant",src:"USDA FDC 171706 \u00b7 1 fruit"},
    {n:"chia seeds",g:3.7,p:2,c:5.1,f:3.7,kcal:58,u:"tbsp",frac:true,max:3,slot:"am",t:1,k:"plant",src:"USDA FDC 170554 \u00b7 1 tbsp"},
    {n:"ground flaxseed",g:3,p:1.3,c:2,f:3,kcal:37,u:"tbsp",frac:true,max:3,slot:"am",t:1,k:"plant",src:"USDA FDC 169414 \u00b7 1 tbsp ground"},
    {n:"hemp seeds",g:4.9,p:3.2,c:0.9,f:4.9,kcal:55,u:"tbsp",frac:true,max:3,slot:"am",t:1,k:"plant",src:"USDA FDC 170148 \u00b7 1 tbsp"},
    {n:"walnuts",g:4.8,p:1.1,c:1,f:4.8,kcal:48,u:"tbsp",frac:true,max:3,slot:"am",t:1,k:"plant",a:["nut"],src:"USDA FDC 170187 \u00b7 1 tbsp chopped"},
    {n:"olives",g:0.9,p:0.1,c:0.5,f:0.9,kcal:10,u:"tbsp",frac:true,max:4,slot:"pm",t:1,k:"plant",src:"USDA FDC 169094 \u00b7 1 tbsp"},
    /* Tier 2 */
    {n:"almonds",g:4.4,p:1.9,c:1.9,f:4.4,kcal:52,u:"tbsp",frac:true,max:3,slot:"am",t:2,k:"plant",a:["nut"],src:"USDA FDC 170567 \u00b7 1 tbsp"},
    {n:"almond butter",g:8.9,p:3.4,c:3,f:8.9,kcal:98,u:"tbsp",frac:true,max:3,slot:"am",t:2,k:"plant",a:["nut"],src:"USDA FDC 168588 \u00b7 1 tbsp"},
    {n:"peanut butter",g:8.2,p:3.6,c:3.6,f:8.2,kcal:96,u:"tbsp",frac:true,max:3,slot:"am",t:2,k:"plant",a:["peanut"],src:"USDA FDC 172470 \u00b7 1 tbsp"},
    {n:"tahini",g:8.1,p:2.5,c:3.2,f:8.1,kcal:89,u:"tbsp",frac:true,max:3,slot:"any",t:2,k:"plant",a:["sesame"],src:"USDA FDC 170189 \u00b7 1 tbsp"},
    {n:"pumpkin seeds",g:4,p:2.4,c:0.9,f:4,kcal:45,u:"tbsp",frac:true,max:3,slot:"any",t:2,k:"plant",src:"USDA FDC 170556 \u00b7 1 tbsp"},
    {n:"hummus",g:2.7,p:1.2,c:2.2,f:2.7,kcal:36,u:"tbsp",frac:true,max:6,slot:"pm",t:2,k:"plant",a:["sesame"],src:"USDA FDC 174289 \u00b7 1 tbsp"},
    {n:"cheese",g:9.6,p:6.6,c:0.7,f:9.6,kcal:116,u:"oz",frac:true,max:3,slot:"any",t:2,k:"dairy",a:["dairy"],src:"USDA FDC 328637 \u00b7 1 oz cheddar"},
    {n:"sunflower seeds",g:4.0,p:1.5,c:1.9,f:4.0,kcal:47,u:"tbsp",frac:true,max:3,slot:"any",t:2,k:"plant",src:"USDA FDC 170563 \u00b7 1 tbsp dry roasted"},
    {n:"cashews",g:4.0,p:1.3,c:2.8,f:4.0,kcal:49,u:"tbsp",frac:true,max:3,slot:"any",t:2,k:"plant",a:["nut"],src:"USDA FDC 170571 \u00b7 1 tbsp dry roasted"},
    {n:"pistachios",g:3.5,p:1.6,c:2.2,f:3.5,kcal:44,u:"tbsp",frac:true,max:3,slot:"any",t:2,k:"plant",a:["nut"],src:"USDA FDC 170185 \u00b7 1 tbsp dry roasted"},
    {n:"pecans",g:4.9,p:0.6,c:0.9,f:4.9,kcal:47,u:"tbsp",frac:true,max:3,slot:"am",t:2,k:"plant",a:["nut"],src:"USDA FDC 170182 \u00b7 1 tbsp chopped"},
    /* Tier 3 - cooking fats, deliberately last */
    {n:"olive oil",g:1,p:0,c:0,f:1,kcal:8.84,u:"g",max:27,slot:"pm",t:3,k:"plant",src:"USDA FDC 171413 \u00b7 1 tbsp"},
    {n:"butter",g:11.5,p:0.1,c:0,f:11.5,kcal:102,u:"tbsp",frac:true,max:2,slot:"any",t:3,k:"dairy",a:["dairy"],src:"USDA FDC 173410 \u00b7 1 tbsp"},
    {n:"avocado oil",g:1.0,p:0.0,c:0.0,f:1.0,kcal:8.84,u:"g",max:27,slot:"pm",t:3,k:"plant",src:"USDA FDC 173573 \u00b7 1 g"},
    {n:"coconut oil",g:1.0,p:0.0,c:0.0,f:1.0,kcal:8.92,u:"g",max:27,slot:"any",t:3,k:"plant",a:["coconut"],src:"USDA FDC 171412 \u00b7 1 g"},
    {n:"dark chocolate",g:12.1,p:2.2,c:13.0,f:12.1,kcal:170,u:"oz",frac:true,max:1,slot:"any",t:3,k:"plant",src:"USDA FDC 170273 \u00b7 1 oz, 70 to 85% cacao"}],
  /* Vegetables stay plain strings: client.html and index.html consume FOOD_DB.veg directly.
     They are eaten freely and not calorie-counted, per the Power Food System. */
  /* FRUIT (Jayme 2026-09-18): its own list to pick from. The engine still counts fruit as a carb when
     it builds meals. Tier 1 = most fiber and nutrients for the calories; tier 3 = lower fiber, more
     sugar and calories. */
  fruit:[
    /* Tier 1 - high fiber, nutrient dense */
    {n:"berries",g:16.6,p:1.1,c:16.6,f:0.5,kcal:67,u:"cup",frac:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 171711+167762 \u00b7 1 cup (avg blueberries/strawberries)"},
    {n:"apple",g:25.1,p:0.5,c:25.1,f:0.3,kcal:95,u:"",whole:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 171688 \u00b7 1 medium"},
    {n:"raspberries",g:14.6,p:1.5,c:14.6,f:0.9,kcal:64,u:"cup",frac:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 167755 \u00b7 1 cup"},
    {n:"blackberries",g:13.8,p:2.0,c:13.8,f:0.7,kcal:62,u:"cup",frac:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 173946 \u00b7 1 cup"},
    {n:"strawberries",g:11.1,p:1.0,c:11.1,f:0.4,kcal:46,u:"cup",frac:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 167762 \u00b7 1 cup whole"},
    {n:"blueberries",g:21.5,p:1.0,c:21.5,f:0.4,kcal:84,u:"cup",frac:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 171711 \u00b7 1 cup"},
    {n:"pear",g:27.1,p:0.7,c:27.1,f:0.2,kcal:101,u:"",whole:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 169118 \u00b7 1 medium"},
    {n:"orange",g:15.5,p:1.2,c:15.5,f:0.1,kcal:62,u:"",whole:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 169097 \u00b7 1 fruit"},
    {n:"kiwi",g:10.1,p:0.8,c:10.1,f:0.3,kcal:42,u:"",whole:true,max:3,slot:"am",t:1,k:"plant",src:"USDA FDC 168153 \u00b7 1 fruit"},
    {n:"grapefruit",g:13.2,p:1.0,c:13.2,f:0.1,kcal:52,u:"half",whole:true,max:2,slot:"am",t:1,k:"plant",src:"USDA FDC 174673 \u00b7 1/2 fruit"},
    /* Tier 2 */
    {n:"banana",g:27,p:1.3,c:27,f:0.4,kcal:105,u:"",whole:true,max:2,slot:"am",t:2,k:"plant",src:"USDA FDC 173944 \u00b7 1 medium"},
    {n:"peach",g:14.2,p:1.4,c:14.2,f:0.3,kcal:58,u:"",whole:true,max:2,slot:"am",t:2,k:"plant",src:"USDA FDC 169928 \u00b7 1 medium"},
    {n:"cherries",g:24.6,p:1.7,c:24.6,f:0.3,kcal:97,u:"cup",frac:true,max:1.5,slot:"am",t:2,k:"plant",src:"USDA FDC 171719 \u00b7 1 cup, pitted"},
    {n:"pineapple",g:21.6,p:0.8,c:21.6,f:0.2,kcal:82,u:"cup",frac:true,max:1.5,slot:"am",t:2,k:"plant",src:"USDA FDC 169124 \u00b7 1 cup chunks"},
    {n:"mango",g:24.8,p:1.3,c:24.8,f:0.7,kcal:99,u:"cup",frac:true,max:1.5,slot:"am",t:2,k:"plant",src:"USDA FDC 169910 \u00b7 1 cup pieces"},
    {n:"cantaloupe",g:13.1,p:1.3,c:13.1,f:0.3,kcal:54,u:"cup",frac:true,max:2,slot:"am",t:2,k:"plant",src:"USDA FDC 169092 \u00b7 1 cup cubes"},
    {n:"watermelon",g:11.4,p:0.9,c:11.4,f:0.2,kcal:46,u:"cup",frac:true,max:2,slot:"am",t:2,k:"plant",src:"USDA FDC 167765 \u00b7 1 cup diced"},
    /* Tier 3 - lower fiber, more sugar and calories */
    {n:"grapes",g:27.3,p:1.1,c:27.3,f:0.3,kcal:104,u:"cup",frac:true,max:1.5,slot:"am",t:3,k:"plant",src:"USDA FDC 174683 \u00b7 1 cup"},
    {n:"raisins",g:11.1,p:0.5,c:11.1,f:0.0,kcal:42,u:"box",whole:true,max:2,slot:"am",t:3,k:"plant",src:"USDA FDC 168165 \u00b7 1 mini box (14 g)"},
    {n:"dates",g:18.0,p:0.4,c:18.0,f:0.0,kcal:66,u:"",whole:true,max:3,slot:"am",t:3,k:"plant",src:"USDA FDC 168191 \u00b7 1 medjool date, pitted"}],
  veg:["broccoli","spinach","peppers","zucchini","green beans","asparagus","salad greens",
       "cauliflower","mushrooms","cucumber","tomatoes","cabbage","brussels sprouts","carrots"]
};
/* WEIGHED, NOT MEASURED (Jayme 2026-09-19): every portion prints in ounces (meat, fish, tofu) or grams
   (everything else), because weighing is what the tracking course teaches. Cups, tablespoons, scoops
   and slices are gone. Each food keeps its USDA-sourced macros: GRAMS_PER_UNIT is the gram weight of
   the old serving, derived from the same USDA record (kcal per serving / kcal per 100 g), or the label
   for protein powders. Whole eggs stay a count: a large egg is a standard weight. */
var COUNTABLE={'banana':'medium','apple':'medium','pear':'medium','orange':'medium','kiwi':'','peach':'medium','grapefruit':'',
  'avocado':'','bagel':'medium','English muffin':'','sourdough':'','whole-wheat bread':'','corn tortilla':'','flour tortilla':'',
  'rice cakes':'','dates':'medjool','raisins':'mini box','egg whites':'large'};
var GRAMS_PER_UNIT={"egg whites": 32.7, "nonfat Greek yogurt": 226.2, "low-fat cottage cheese": 226.4, "whey protein powder": 30.4, "plant protein powder": 46, "edamame": 155.4, "2% Greek yogurt": 227.4, "potatoes": 155.8, "sweet potato": 200.0, "oats": 81.0, "lentils": 198.3, "black beans": 172.0, "chickpeas": 164.0, "green peas": 160.3, "butternut squash": 205.0, "corn": 149.0, "pinto beans": 171.3, "kidney beans": 177.2, "barley": 156.9, "popcorn": 8.0, "white rice": 157.7, "brown rice": 201.6, "quinoa": 185.0, "sourdough": 43.0, "whole-wheat pasta": 140.3, "corn tortilla": 23.9, "whole-wheat bread": 32.1, "English muffin": 57.1, "rice cakes": 9.0, "cream of rice": 244.2, "couscous": 157.1, "white pasta": 139.9, "bagel": 104.9, "flour tortilla": 49.2, "granola": 122.1, "avocado": 135.9, "chia seeds": 11.9, "ground flaxseed": 6.9, "hemp seeds": 9.9, "walnuts": 7.3, "olives": 8.6, "almonds": 9.0, "almond butter": 16.0, "peanut butter": 16.1, "tahini": 15.0, "pumpkin seeds": 8.1, "hummus": 15.2, "sunflower seeds": 8.1, "cashews": 8.5, "pistachios": 7.7, "pecans": 6.8, "butter": 14.2, "berries": 150.6, "apple": 182.7, "raspberries": 123.1, "blackberries": 144.2, "strawberries": 143.8, "blueberries": 147.4, "pear": 177.2, "orange": 131.9, "kiwi": 68.9, "grapefruit": 123.8, "banana": 118.0, "peach": 148.7, "cherries": 154.0, "pineapple": 164.0, "mango": 165.0, "cantaloupe": 158.8, "watermelon": 153.3, "grapes": 150.7, "raisins": 14.0, "dates": 23.8, "cheese": 28.35, "dark chocolate": 28.35};
(function(){
  ['protein','carb','fat','fruit'].forEach(function(cat){
    (FOOD_DB[cat]||[]).forEach(function(f){
      f.cat=cat;
      var g=GRAMS_PER_UNIT[f.n]; if(!g) return;
      f.gpu=g; f.unitWas=f.u;
      /* Countable foods read better as a thing plus its weight: "1 medium banana (118 g)". */
      if(Object.prototype.hasOwnProperty.call(COUNTABLE, f.n)){ f.desc=COUNTABLE[f.n]; return; }
      f.g=f.g/g; f.p=f.p/g; f.c=f.c/g; f.f=f.f/g; f.kcal=f.kcal/g;
      f.max=Math.round((f.max||1)*g); f.u='g'; f.whole=false; f.frac=false;
    });
  });
})();
/* Vegetables print by weight too. Grams in one cup, USDA household weights. */
var VEG_G={broccoli:91, spinach:30, peppers:92, zucchini:124, 'green beans':110, asparagus:134, 'salad greens':47,
  cauliflower:107, mushrooms:70, cucumber:119, tomatoes:180, cabbage:89, 'brussels sprouts':88, carrots:128};
function vegGrams(n, cups){ return Math.max(25, Math.round((VEG_G[n]||90)*(cups||1)/5)*5); }

/* ═══════════════════════════════════════════════════════════════════════════
   PRODUCE AS THREE NUMBERS — VEGETABLES, FRUIT, AND THE FIBRE THAT FALLS OUT
   (Jayme 2026-10-29)

   The produce target is still ONE number to hit. What is new is that the system can now show the
   three numbers underneath it: how much of that produce is vegetables, how much is fruit, and how
   much fibre the plan therefore produces.

   This does NOT add a fourth thing to track. topics/fiber.md stands: she gets a produce target and
   fibre is the byproduct. The reason to compute it is so the honest answer is available when she
   asks — "you are at 31 grams, you just were not counting it" — instead of being a guess.

   THE SPLIT is 60 percent vegetables, 40 percent fruit, which is what the dashboard has been
   telling members in plain words since September. Phase nudges it: on Lean, vegetables carry more
   because they are cheaper calorically; on Strong and Reverse, fruit earns more room because carbs
   are welcome there. A member can set her own grams instead (RECOMMENDED vs CUSTOM).

   THE FIBRE NUMBER is computed from HER OWN FOODS, not from a category average. There is no usable
   published average for "fruit" versus "vegetables" — water content makes a per-100 g category
   figure close to meaningless — so every food below carries its own USDA value and the plan sums
   what she actually eats. Same method as every other number in this engine.

   THE RECOMMENDED INTAKE is 14 g of fibre per 1,000 kcal. That is the basis of the US Adequate
   Intake (Institute of Medicine, carried into the Dietary Guidelines Appendix E-3.1 Table A4), and
   it scales with calories exactly the way the produce target already does.

   ON A GLP-1 THIS INVERTS, which the engine already knew for recipes and now knows for the target:
   produce comes down 20 percent and the split leans toward fruit, because volume is the constraint
   and high-fibre vegetables fill her up before protein does. Protein still wins. Fibre gives way.
   ═══════════════════════════════════════════════════════════════════════════ */

/* g total dietary fibre per 100 g, AS EATEN. USDA FoodData Central, same records as the macros
   above. Keys are lowercase so recipe ingredient names ("Blueberries") match too. A food absent
   from this table contributes no fibre rather than a guess. */
var FIBER_100G={
  /* protein */
  'extra-firm tofu':2.0,'tofu':1.2,'seitan':0.6,'edamame':5.2,'plant protein powder':5.0,
  /* carbs and grains */
  'oats':10.1,'rolled oats':10.1,'certified gluten-free oats':10.1,'potatoes':2.2,'sweet potato':3.3,
  'lentils':7.9,'black beans':8.7,'chickpeas':7.6,'green peas':5.5,'peas':5.5,'butternut squash':2.0,
  'corn':2.0,'pinto beans':9.0,'kidney beans':6.4,'white beans':6.3,'barley':3.8,'popcorn':14.5,
  'white rice':0.3,'brown rice':1.6,'quinoa':2.8,'sourdough':2.4,'whole-wheat pasta':4.5,
  'corn tortilla':5.2,'whole-wheat bread':7.0,'english muffin':4.0,'rice cakes':4.2,
  'cream of rice':0.4,'couscous':1.4,'white pasta':1.8,'bagel':2.3,'flour tortilla':2.3,'granola':7.5,
  'flour':2.7,'gluten-free flour':2.7,'farro':3.5,'bulgur':4.5,
  /* fruit */
  'berries':2.2,'apple':2.4,'green apple':2.4,'raspberries':6.5,'blackberries':5.3,'strawberries':2.0,
  'blueberries':2.4,'dried blueberries':7.0,'pear':3.1,'orange':2.4,'kiwi':3.0,'grapefruit':1.6,
  'banana':2.6,'peach':1.5,'peaches':1.5,'cherries':2.1,'pineapple':1.4,'mango':1.6,'cantaloupe':0.9,
  'watermelon':0.4,'grapes':0.9,'raisins':3.7,'dates':6.7,'plum':1.4,'apricot':2.0,'figs':2.9,
  /* fats, nuts and extras */
  'avocado':6.7,'chia seeds':34.4,'ground flaxseed':27.3,'flaxseed':27.3,'hemp seeds':4.0,
  'walnuts':6.7,'olives':3.2,'almonds':12.5,'almond butter':10.3,'peanut butter':6.0,
  'sunflower seed butter':9.0,'tahini':9.3,'pumpkin seeds':6.0,'hummus':6.0,'sunflower seeds':8.6,
  'cashews':3.3,'pistachios':10.6,'pecans':9.6,'dark chocolate':10.9,
  'unsweetened shredded coconut':16.3,'shredded coconut':16.3,'coconut milk':2.2,'coconut water':0,
  'unsweetened almond milk':0.3,'unsweetened oat milk':0.8,'cacao nibs':27.0,'cocoa powder':33.2,
  /* vegetables that turn up as recipe ingredients but are not on the veg pick list */
  'kale':4.1,'onion':1.7,'red onion':1.7,'green onion':2.6,'garlic':2.1,'bell pepper':1.9,
  'red bell pepper':2.1,'celery':1.6,'beets':2.0,'eggplant':2.5,'squash':1.1,'leeks':1.8,
  'artichoke':5.4,'sauerkraut':2.9,'snap peas':2.6,'bok choy':1.0,'arugula':1.6,'romaine':2.1
};
/* The 14 pick-list vegetables, per 100 g as eaten. Same USDA records as VEG_G above. */
var VEG_FIB={broccoli:3.3, spinach:2.2, peppers:1.9, zucchini:1.0, 'green beans':3.2, asparagus:2.0,
  'salad greens':2.1, cauliflower:2.3, mushrooms:1.0, cucumber:0.5, tomatoes:1.2, cabbage:1.9,
  'brussels sprouts':2.6, carrots:2.8};
var VEG_FIB_AVG=2.0;                                  // the list average, for a vegetable off the list
(function(){ for(var n in VEG_FIB) FIBER_100G[n]=VEG_FIB[n]; })();
/* Hang the fibre value on the food rows so a caller holding a food does not need the table. */
(function(){
  ['protein','carb','fat','fruit'].forEach(function(cat){
    (FOOD_DB[cat]||[]).forEach(function(f){
      var v=FIBER_100G[String(f.n).toLowerCase()];
      f.fib=(v===undefined)?0:v;
    });
  });
})();

var FIBER_PER_1000=14;                                // g per 1,000 kcal — the US Adequate Intake basis
function fiberTarget(calories){ return Math.round((+calories||0)/1000*FIBER_PER_1000); }

/* Share of the produce target that is FRUIT. The rest is vegetables. */
var FRUIT_SHARE={"Lean":0.35, "Sustain":0.40, "Long":0.40, "Strong":0.45, "Reverse Diet":0.45};

/* How many GRAMS of food a portion is, whatever unit it prints in. Weighed foods print in grams
   already; meat and fish print in ounces; a countable food (a banana, an egg) keeps its unit and
   carries its gram weight on .gpu. */
function gramsOf(f, units){
  if(!f) return 0;
  var u=+units||0;
  if(f.u==='g')  return u;
  if(f.u==='oz') return u*28.3495;
  if(f.gpu)      return u*f.gpu;
  return 0;
}
/* Fibre in one plan part. Parts come in three shapes: a vegetable (grams already), a FOOD_DB food
   (look it up), or a recipe ingredient (carries gpe, grams per each, from recipeWeigh). */
function fiberOfPart(p){
  if(!p) return 0;
  if(p.veg) return (+p.grams||0)/100*(VEG_FIB[p.n]!==undefined?VEG_FIB[p.n]:VEG_FIB_AVG);
  var f=(typeof foodByName==='function')?foodByName(p.n):null;
  if(f && f.fib) return gramsOf(f, p.units)/100*f.fib;
  var fib=FIBER_100G[String(p.n||'').toLowerCase()];
  if(fib===undefined || !fib) return 0;
  var g=p.gpe ? (+p.units||0)*(+p.gpe)
              : (p.u==='g' ? (+p.units||0) : (p.u==='oz' ? (+p.units||0)*28.3495 : 0));
  return g/100*fib;
}
function fiberOfParts(parts){
  return (parts||[]).reduce(function(a,p){ return a+fiberOfPart(p); }, 0);
}
/* Fibre in a built day (a {meals:[{parts}]} row) and in a whole plan (the average day). */
function fiberOfDay(day){
  return Math.round((day&&day.meals||[]).reduce(function(a,m){ return a+fiberOfParts(m.parts); }, 0));
}
function fiberOfPlan(plan){
  var ds=(plan&&plan.days)||[];
  if(!ds.length) return 0;
  return Math.round(ds.reduce(function(a,d){ return a+fiberOfDay(d); }, 0)/ds.length);
}

/* The fibre an average day of a delivered DECK carries: every option in a slot averaged, then the
   slots summed. This is the number that answers "what is my fibre actually doing", because it is
   read off the meals she was given rather than off a chart. */
function fiberOfDeck(deck){
  var slots=(deck&&deck.slots)||[];
  if(!slots.length) return 0;
  var total=0;
  slots.forEach(function(sl){
    var opts=sl.options||[];
    if(!opts.length) return;
    total += opts.reduce(function(a,o){ return a+fiberOfParts(o.parts); }, 0)/opts.length;
  });
  return Math.round(total);
}

/* The produce target split three ways, plus the fibre it is expected to produce. */
function produceSplit(calories, track, sel){
  sel=sel||{};
  var total=produceTarget(calories, track);
  var share=FRUIT_SHARE[track]; if(share===undefined) share=0.40;
  var glp=(typeof glp1On==='function') && glp1On(sel);
  if(glp){ total=Math.round(total*GLP1.vegFactor/50)*50; share=Math.min(0.6, share+0.10); }
  var cf=+((sel.produce||{}).fruit)||0, cv=+((sel.produce||{}).veg)||0;
  var custom=(cf>0 || cv>0), fruit, veg;
  if(custom){ fruit=Math.round(cf); veg=Math.round(cv); total=fruit+veg; }
  else { fruit=Math.round(total*share/25)*25; veg=total-fruit; }
  /* Fibre from the produce alone, using her own picked foods where she has picked some. */
  var fFib=avgFiber100(((sel.fruit||[]).length?sel.fruit:null), 'fruit');
  var vFib=avgFiber100(((sel.veg||[]).length?sel.veg:null), 'veg');
  return {total:total, fruit:fruit, veg:veg, fruitShare:(total?Math.round(fruit/total*100):0),
          custom:custom, glp1:glp, target:fiberTarget(calories),
          fiberFruit:Math.round(fruit/100*fFib), fiberVeg:Math.round(veg/100*vFib),
          fiberProduce:Math.round(fruit/100*fFib + veg/100*vFib),
          per100:{fruit:Math.round(fFib*10)/10, veg:Math.round(vFib*10)/10}};
}
/* Average fibre per 100 g across a set of foods: her picks when she has made them, else the
   whole list. This is why the number is hers and not a category average off a chart. */
function avgFiber100(names, kind){
  var vals=[];
  if(kind==='veg'){
    var vl=(names&&names.length)?names:(FOOD_DB.veg||[]);
    vl.forEach(function(n){ var v=VEG_FIB[n]; vals.push(v===undefined?VEG_FIB_AVG:v); });
  } else {
    var fl=FOOD_DB.fruit||[];
    fl.forEach(function(f){
      if(names && names.length && names.indexOf(f.n)<0) return;
      vals.push(f.fib||0);
    });
  }
  if(!vals.length) return kind==='veg'?VEG_FIB_AVG:2.6;
  return vals.reduce(function(a,b){ return a+b; },0)/vals.length;
}



/* ===== NAMED MEALS (LP's own) =====
   Method borrowed from how the best recipe products work (Exceed OS analysis, 2026-09-01): obvious
   meals beat clever ones, low effort and batch-friendly, repetition is a feature. The RECIPES are
   ours, not theirs: each is a meal shape built only from sourced FOOD_DB foods, portioned to the
   member's numbers by the same fill logic as every other option. A template is used only when her
   food list and eating style can actually make it. */
var MEAL_NICE={'chicken breast':'Chicken','turkey breast':'Turkey','93% ground turkey':'Ground Turkey',
  'white fish (cod or tilapia)':'White Fish','canned tuna':'Tuna','shrimp':'Shrimp','egg whites':'Egg White',
  'nonfat Greek yogurt':'Greek Yogurt','low-fat cottage cheese':'Cottage Cheese','whey protein powder':'Protein',
  'plant protein powder':'Plant Protein','salmon':'Salmon','sirloin steak':'Steak','93% ground beef':'Lean Beef',
  'chicken thighs':'Chicken Thigh','pork tenderloin':'Pork Tenderloin','whole eggs':'Egg','extra-firm tofu':'Tofu',
  'tempeh':'Tempeh','seitan':'Seitan','edamame':'Edamame','ribeye':'Ribeye','80/20 ground beef':'Beef',
  'potatoes':'Potatoes','sweet potato':'Sweet Potato','oats':'Oats','lentils':'Lentil','black beans':'Black Bean',
  'chickpeas':'Chickpea','green peas':'Pea','butternut squash':'Squash','berries':'Berry','banana':'Banana',
  'apple':'Apple','corn':'Corn','white rice':'Rice','brown rice':'Brown Rice','quinoa':'Quinoa','sourdough':'Toast',
  'whole-wheat pasta':'Pasta','white pasta':'Pasta','corn tortilla':'Taco','bagel':'Bagel',
  'broccoli':'Broccoli','spinach':'Spinach','peppers':'Peppers','zucchini':'Zucchini','green beans':'Green Beans',
  'asparagus':'Asparagus','salad greens':'Greens','cauliflower':'Cauliflower','mushrooms':'Mushrooms',
  'cucumber':'Cucumber','tomatoes':'Tomatoes','cabbage':'Cabbage','brussels sprouts':'Brussels Sprouts','carrots':'Carrots',
  '96% ground beef':'Lean Ground Beef','90% ground beef':'Ground Beef','ground bison':'Bison','ground chicken':'Ground Chicken','flank steak':'Flank Steak','filet mignon':'Filet','NY strip steak':'Strip Steak','eye of round steak':'Steak','pork chop':'Pork Chop','deli turkey':'Turkey','canned chicken':'Chicken','2% Greek yogurt':'Greek Yogurt'};
function mealNice(n){ return MEAL_NICE[n] || (n ? n.charAt(0).toUpperCase()+n.slice(1) : ''); }
/* Vegetables that are eaten raw in a no-cook meal. */
var RAW_VEG=['salad greens','spinach','cucumber','tomatoes','peppers','carrots','cabbage'];
var MEAL_TEMPLATES=[
  /* breakfast */
  {id:'parfait', slot:'am', nocook:true, veg:false, protein:['nonfat Greek yogurt','2% Greek yogurt','whey protein powder'], carb:['berries','banana','apple','granola'],
   fat:['walnuts','almonds','chia seeds','hemp seeds','pumpkin seeds','ground flaxseed','almond butter','peanut butter'], minUnits:{'nonfat Greek yogurt':1},
   name:function(r){ return 'Greek Yogurt '+(r.fruit?mealNice(r.fruit)+' ':'')+'Parfait'; }, lead:['nonfat Greek yogurt'], boost:['whey protein powder'], carbs:2},
  {id:'scramble', slot:'am', veg:true, lead:['whole eggs','egg whites'], boost:['egg whites','turkey breast'], protein:['whole eggs','egg whites','turkey breast'], carb:['sourdough','potatoes','sweet potato','bagel'],
   vegs:['spinach','peppers','onions','tomatoes','mushrooms','zucchini','asparagus'], fat:['avocado','cheese','butter'], name:function(r){ return (r.p==='egg whites'?'Egg White':'Egg')+' Scramble with '+mealNice(r.v||'spinach')+(r.c?' and '+mealNice(r.c):''); }},
  {id:'oats', slot:'am', nocook:true, veg:false, protein:['whey protein powder','plant protein powder','nonfat Greek yogurt','egg whites'], carb:['oats','berries','banana'],
   fat:['peanut butter','almond butter','chia seeds','walnuts','hemp seeds'], name:function(r){ return 'Overnight Protein Oats'+(r.fruit?' with '+(r.fruit==='berries'?'Berries':mealNice(r.fruit)):''); }, needs:['oats'], carbs:2, minUnits:{'oats':0.5}},
  {id:'cottage', slot:'am', nocook:true, veg:false, protein:['low-fat cottage cheese'], carb:['berries','apple','banana'],
   fat:['almonds','walnuts','pumpkin seeds','chia seeds'], name:function(r){ return 'Cottage Cheese and '+mealNice(r.fruit||r.c||'berries')+' Bowl'; }, boost:['nonfat Greek yogurt'], carbs:2},
  {id:'btacos', slot:'am', veg:true, protein:['whole eggs','egg whites','93% ground turkey'], carb:['corn tortilla','potatoes'],
   fat:['avocado','cheese'], vegs:['peppers','spinach','onions','tomatoes'], name:function(){ return 'Breakfast Tacos'; }, lead:['whole eggs','egg whites'], boost:['egg whites'], needs:['corn tortilla']},
  {id:'smoothie', slot:'am', nocook:true, veg:false, protein:['whey protein powder','plant protein powder','nonfat Greek yogurt'], carb:['banana','berries','oats'],
   fat:['almond butter','peanut butter','chia seeds','hemp seeds','ground flaxseed'], name:function(r){ return mealNice(r.fruit||'berries')+' Protein Smoothie'; }, lead:['whey protein powder','plant protein powder'], boost:['nonfat Greek yogurt'], carbs:2, needsAny:['banana','berries']},
  {id:'tofuscramble', slot:'am', veg:true, protein:['extra-firm tofu'], carb:['potatoes','sourdough','sweet potato'],
   fat:['avocado','hemp seeds'], name:function(r){ return 'Tofu Scramble with '+mealNice(r.c||'potatoes'); }},
  /* lunch and dinner */
  {id:'bowl', slot:'pm', veg:true, protein:['chicken breast','chicken thighs','93% ground turkey','sirloin steak','flank steak','96% ground beef','ground bison','ground chicken','salmon','shrimp','pork tenderloin','extra-firm tofu','tempeh','seitan'],
   carb:['white rice','brown rice','quinoa'], fat:['avocado','olive oil','tahini'],
   name:function(r){ return mealNice(r.p)+', '+mealNice(r.c)+' and '+mealNice(r.v||'broccoli')+' Bowl'; }},
  {id:'sheetpan', slot:'pm', veg:true, protein:['salmon','white fish (cod or tilapia)','sirloin steak','NY strip steak','filet mignon','eye of round steak','chicken breast','pork tenderloin','pork chop','chicken thighs','turkey breast','ribeye'],
   carb:['potatoes','sweet potato','butternut squash'], fat:['olive oil','butter'],
   name:function(r){ return mealNice(r.p)+' with Roasted '+mealNice(r.c)+' and '+mealNice(r.v||'green beans'); }},
  {id:'tacos', slot:'pm', veg:true, protein:['93% ground turkey','96% ground beef','93% ground beef','90% ground beef','ground chicken','chicken breast','shrimp','white fish (cod or tilapia)','80/20 ground beef'],
   carb:['corn tortilla','black beans'], fat:['avocado','cheese'], name:function(r){ return mealNice(r.p)+' Tacos'; }, needs:['corn tortilla'], carbs:2},
  {id:'burrito', slot:'pm', veg:true, protein:['chicken breast','96% ground beef','93% ground beef','93% ground turkey','sirloin steak','flank steak','extra-firm tofu'],
   carb:['white rice','brown rice','black beans'], fat:['avocado','cheese'], vegs:['peppers','onions','salad greens','tomatoes'], carbs:1, name:function(r){ return mealNice(r.p)+' Burrito Bowl'; }},
  {id:'pasta', slot:'pm', veg:true, protein:['93% ground beef','93% ground turkey','chicken breast','shrimp'],
   carb:['whole-wheat pasta','white pasta'], fat:['olive oil','cheese'], name:function(r){ return mealNice(r.p)+' Pasta with '+mealNice(r.v||'spinach'); }},
  {id:'stirfry', slot:'pm', veg:true, protein:['chicken breast','shrimp','sirloin steak','flank steak','pork tenderloin','extra-firm tofu','tempeh','edamame'],
   carb:['white rice','brown rice','quinoa'], fat:['olive oil'], vegs:['broccoli','peppers','zucchini','green beans','asparagus','snap peas','mushrooms','onions'], name:function(r){ return mealNice(r.p)+' Stir-Fry'; }},
  {id:'salad', slot:'pm', veg:true, protein:['chicken breast','salmon','canned tuna','shrimp','turkey breast','whole eggs','edamame'],
   carb:['chickpeas','quinoa','sweet potato','sourdough'], fat:['avocado','olives','olive oil','walnuts','cheese','hummus'],
   vegs:['salad greens','spinach','peppers','tomatoes','cucumber'], name:function(r){ return mealNice(r.p)+' Power Salad'; }},
  {id:'sandwich', slot:'pm', veg:true, protein:['turkey breast','deli turkey','canned tuna','canned chicken','chicken breast'], carb:['sourdough','whole-wheat bread','bagel'],
   fat:['avocado','hummus','cheese'], name:function(r){ return mealNice(r.p)+' and '+mealNice(r.f||'avocado')+' Sandwich'; }},
  /* NO-COOK lunches and dinners (Jayme 2026-09-19): assembled from ready-to-eat foods, raw vegetables only. */
  {id:'nc_sandwich', slot:'pm', nocook:true, veg:true, protein:['deli turkey','canned chicken','canned tuna'], carb:['whole-wheat bread','sourdough','English muffin','bagel'],
   fat:['cheese','avocado','hummus'], vegs:RAW_VEG, name:function(r){ return mealNice(r.p)+' Sandwich'+(r.f?' with '+mealNice(r.f):''); }, needsAny:['whole-wheat bread','sourdough','English muffin','bagel']},
  {id:'nc_wrap', slot:'pm', nocook:true, veg:true, protein:['canned chicken','deli turkey','canned tuna'], carb:['flour tortilla','corn tortilla'],
   fat:['avocado','hummus','cheese'], vegs:RAW_VEG, name:function(r){ return mealNice(r.p)+' Wrap'; }, needsAny:['flour tortilla','corn tortilla']},
  {id:'nc_plate', slot:'pm', nocook:true, veg:true, protein:['low-fat cottage cheese','nonfat Greek yogurt','2% Greek yogurt','canned tuna','canned chicken','deli turkey'], carb:['chickpeas','rice cakes','whole-wheat bread'],
   fat:['hummus','avocado','olives'], vegs:RAW_VEG, name:function(r){ return mealNice(r.p)+' and '+mealNice(r.f||'hummus')+' Plate'; }},
  /* A cold plate that needs no bread: yogurt or cottage cheese, fruit, nuts. Covers the no-cook seat
     for anyone whose carbs are rice and potatoes (Melissa, 2026-10-02). */
  {id:'nc_bowl', slot:'pm', nocook:true, veg:false, protein:['low-fat cottage cheese','nonfat Greek yogurt','2% Greek yogurt','whey protein powder'],
   carb:['berries','apple','strawberries','blueberries','raspberries','banana','orange','peach','pear','cherries','granola','oats'],
   fat:['almonds','walnuts','cashews','pecans','peanut butter','almond butter','chia seeds','pumpkin seeds','sunflower seeds','hemp seeds','dark chocolate'],
   name:function(r){ return mealNice(r.p)+' and '+mealNice(r.c)+' Bowl'; }, carbs:2},
  {id:'nc_plant', slot:'pm', nocook:true, veg:true, protein:['edamame','extra-firm tofu','plant protein powder','2% Greek yogurt','low-fat cottage cheese'], carb:['chickpeas','black beans','whole-wheat bread','sourdough','rice cakes'],
   fat:['hummus','avocado'], vegs:RAW_VEG, lead:['edamame','extra-firm tofu'], boost:['plant protein powder'],
   name:function(r){ return mealNice(r.p)+' and '+mealNice(r.c||'chickpeas')+' Salad'; }},
  {id:'grainbowl', slot:'pm', veg:true, protein:['extra-firm tofu','tempeh','seitan','edamame'], carb:['lentils','chickpeas','quinoa','black beans'],
   fat:['tahini','hummus','avocado'], name:function(r){ return mealNice(r.p)+' and '+mealNice(r.c)+' Bowl'; }}
];
MEAL_NICE['avocado']='Avocado'; MEAL_NICE['hummus']='Hummus'; MEAL_NICE['cheese']='Cheese';
/* Order a template's foods: her starred foods first, then her picks, then the template's own order. */
function tplPool(pool, names, picks, starred){
  var inTpl=pool.filter(function(f){ return names.indexOf(f.n)>=0; });
  var rank=function(f){ var st=(starred||[]).indexOf(f.n); if(st>=0) return st; return (picks&&picks.length&&picks.indexOf(f.n)>=0) ? 10 : 20+names.indexOf(f.n); };
  return inTpl.sort(function(a,b){ return rank(a)-rank(b); });
}
function mealName(tpl, opt){
  var ps=opt.parts||[], role=function(list){ return ps.filter(function(x){ return !x.veg && list.indexOf(x.n)>=0; }).map(function(x){ return x.n; }); };
  var pr=role(tpl.protein), cr=role(tpl.carb), fr=role(tpl.fat||[]), vg=ps.filter(function(x){ return x.veg; })[0];
  var fruit=cr.filter(function(n){ return /berries|banana|apple/.test(n); })[0];
  try { return tpl.name({p:pr[0], c:cr[0], fruit:fruit, f:fr[0], v:vg&&vg.n}); } catch(e){ return ''; }
}
/* A plain, honest name for a meal that did not come from a template: lead protein, carb, vegetable. */
function plainMealName(opt){
  var ps=opt.parts||[], P=ps.filter(function(x){ return !x.veg && (FOOD_DB.protein||[]).some(function(f){ return f.n===x.n; }); }),
      C=ps.filter(function(x){ return !x.veg && (FOOD_DB.carb||[]).concat(FOOD_DB.fruit||[]).some(function(f){ return f.n===x.n; }); }), V=ps.filter(function(x){ return x.veg; });
  if(P[0] && /protein powder/.test(P[0].n)) return 'Protein Shake'+(C[0]?' with '+(C[0].n==='berries'?'Berries':mealNice(C[0].n)):'');
  if(P[0] && /yogurt|cottage/.test(P[0].n)) return mealNice(P[0].n)+(C[0]?' and '+(C[0].n==='berries'?'Berry':mealNice(C[0].n)):'')+' Bowl';
  if(P[0] && C.some(function(x){ return x.n==='oats'; })) return 'Oatmeal with '+mealNice(P[0].n)+' on the Side';
  var bits=[P[0]&&mealNice(P[0].n), C[0]&&mealNice(C[0].n), V[0]&&mealNice(V[0].n)].filter(Boolean);
  if(!bits.length) return '';
  return bits.length===1 ? bits[0]+' Plate' : bits.slice(0,-1).join(', ')+' and '+bits[bits.length-1]+' Plate';
}

/* ===== RECIPES (white-label library in recipe-data.js) =====
   A recipe stays the recipe. We scale the whole thing to her protein, add a side from the recipe's
   own pairing list when calories are still short, and swap an ingredient only when her eating style
   or allergies require it. A recipe that cannot land her numbers is simply not offered. */
var RECIPE_STYLE_BLOCK={vegan:'M P R F S E D', vegetarian:'M P R F S', pescatarian:'M P R', 'no red meat':'R', 'no pork':'P'};
var RECIPE_ALLERGY_TAG={dairy:'D', egg:'E', fish:'F', shellfish:'S', nut:'N', peanut:'K', gluten:'G', soy:'Y'};
var RECIPE_SEC={mf:'Meat and fish', pp:'Plant protein', ed:'Eggs and dairy', pw:'Protein powder', cg:'Carbs and grains',
                fr:'Fruit', vg:'Vegetables', fx:'Fats, nuts and extras', ps:'Pantry and spices'};
function recipeBlocked(sel){
  var b=[];
  styleList(sel.style).forEach(function(st){ (RECIPE_STYLE_BLOCK[st]||'').split(' ').filter(Boolean).forEach(function(x){ if(b.indexOf(x)<0) b.push(x); }); });
  (sel.allergies||[]).forEach(function(a){ if(RECIPE_ALLERGY_TAG[a]) b.push(RECIPE_ALLERGY_TAG[a]); });
  return b;
}
/* The recipe's ingredients after any swaps her style or allergies require, or null if it cannot be made. */
function recipeIngredients(r, sel){
  var blocked=recipeBlocked(sel), swaps=(typeof RECIPE_SWAPS!=='undefined')?RECIPE_SWAPS:[], out=[], subs=[];
  for(var i=0;i<r.ing.length;i++){
    var g=r.ing[i], name=g[2], tags=(g[3]||'').split(' ').filter(Boolean);
    var bad=tags.filter(function(t){ return blocked.indexOf(t)>=0; });
    if(bad.length){
      if(bad.length>1) return null;                                  // one swap clears one conflict
      var sw=swaps.filter(function(x){ return x.match.test(name) && x.need===bad[0]; })[0];
      if(!sw) return null;
      var left=(sw.tags||'').split(' ').filter(Boolean).concat(tags.filter(function(t){ return t!==sw.need; }));
      if(left.some(function(t){ return blocked.indexOf(t)>=0; })) return null;
      name=sw.to;
    }
    /* A food she turned off or won't eat: swap in a like-for-like substitute (FOOD_SUBSTITUTES)
       instead of losing the recipe. Seasonings are exempt, the same as the dislike filter. */
    if(g[4]!=='ps'){
      var DIS=subDislikeRx(sel);
      if(DIS && DIS.test(String(name))){
        var to=subFor(name, sel); if(!to) return null;
        subs.push([name, to]); name=to;
      }
    }
    var st=foodState(name, name===g[2] ? g[5] : (g[5] || foodState(g[2], '')));
    var w=recipeWeigh(g[0], g[1], name, g[4], st);
    out.push([w[0], w[1], w[2], g[4], w[3]||0, st]);
  }
  out.subs=subs;
  return out;
}

/* ===== FOOD SUBSTITUTES (Jayme, Dec 9 2026) =====
   RULE: when a member turns a food off (Customize your foods, or her don't-eat list), the generator
   swaps in an appropriate alternative (turkey breast for chicken breast) instead of dropping the
   recipe. Candidates are tried in order; one is used only if she eats it, it fits her eating style
   and allergies (tags use the recipe letters: M meat, P pork, R red meat, F fish, S shellfish,
   E egg, D dairy, N tree nut, K peanut, G gluten, Y soy), and it isn't on her don't-eat list too.
   Swaps stay inside the same macro shape (lean protein for lean protein, grain for grain), so the
   recipe's own macros still hold. No candidate left = the recipe is not offered, as before.
   Documented in ~/.claude/skills/dashboard-studio/references/nutrition-engine.md. */
var FOOD_SUBSTITUTES=[
  {match:/chicken breast|chicken tender|rotisserie chicken|canned (organic )?chicken|canned chicken|shredded chicken|grilled chicken|cooked chicken|chicken meat/i,
    to:[['turkey breast','M'],['pork tenderloin','M P'],['white fish fillet','F'],['extra-firm tofu','Y']]},
  {match:/chicken thigh|chicken leg|whole chicken/i, to:[['turkey thigh','M'],['pork tenderloin','M P'],['salmon fillet','F']]},
  {match:/ground chicken/i, to:[['ground turkey','M'],['lean ground beef','M R'],['ground bison','M R']]},
  {match:/ground turkey/i, to:[['ground chicken','M'],['lean ground beef','M R'],['ground bison','M R']]},
  {match:/roast turkey|turkey breast|turkey meat|deli turkey/i, to:[['chicken breast','M'],['pork tenderloin','M P']]},
  {match:/chicken sausage|turkey sausage|breakfast sausage/i, to:[['turkey sausage','M'],['chicken sausage','M']]},
  {match:/ground beef|ground bison|ground lamb|ground pork/i, to:[['ground turkey','M'],['ground chicken','M'],['ground bison','M R']]},
  {match:/steak|sirloin|flank|filet mignon|tenderloin|eye of round|brisket|chuck|stew meat/i, to:[['pork tenderloin','M P'],['chicken breast','M'],['turkey breast','M']]},
  {match:/pork/i, to:[['chicken breast','M'],['turkey breast','M']]},
  {match:/turkey bacon/i, to:[['chicken sausage','M']]},
  {match:/bacon|prosciutto|ham\b/i, to:[['turkey bacon','M'],['chicken sausage','M']]},
  {match:/smoked salmon/i, to:[['canned tuna','F'],['canned salmon','F']]},
  {match:/salmon|trout|arctic char/i, to:[['trout fillet','F'],['white fish fillet','F'],['chicken breast','M']]},
  {match:/\bcod\b|tilapia|haddock|halibut|sea bass|mahi|white fish|pollock/i, to:[['white fish fillet','F'],['shrimp','S'],['chicken breast','M']]},
  {match:/tuna/i, to:[['canned salmon','F'],['canned chicken breast','M']]},
  {match:/shrimp|prawn|scallop|crab|lobster|clam|squid/i, to:[['white fish fillet','F'],['chicken breast','M']]},
  {match:/tofu/i, to:[['tempeh','Y'],['chickpeas','']]},
  {match:/tempeh/i, to:[['extra-firm tofu','Y'],['chickpeas','']]},
  {match:/cottage cheese/i, to:[['nonfat Greek yogurt','D'],['dairy-free Greek-style yogurt','']]},
  {match:/greek yogurt|\byogurt\b/i, to:[['cottage cheese','D'],['skyr','D'],['dairy-free Greek-style yogurt','']]},
  {match:/ricotta/i, to:[['cottage cheese','D']]},
  {match:/feta|goat'?s? cheese|queso fresco/i, to:[['goat cheese','D'],['feta','D'],['parmesan','D']]},
  {match:/egg white/i, to:[['liquid egg whites','E'],['whole eggs','E']]},
  {match:/quinoa/i, to:[['brown rice',''],['farro','G'],['white rice','']]},
  {match:/brown rice|white rice|jasmine rice|basmati/i, to:[['quinoa',''],['white rice',''],['brown rice','']]},
  {match:/couscous|farro|barley|bulgur/i, to:[['quinoa',''],['brown rice','']]},
  {match:/sweet potato/i, to:[['potato',''],['butternut squash','']]},
  {match:/russet|fingerling|red potato|\bpotato/i, to:[['sweet potato',''],['butternut squash','']]},
  {match:/pasta|spaghetti|penne|rotini|noodle/i, to:[['chickpea pasta',''],['brown rice pasta',''],['whole wheat pasta','G']]},
  {match:/black beans|white beans|cannellini|navy beans|kidney beans|pinto|great northern/i, to:[['chickpeas',''],['black beans',''],['lentils','']]},
  {match:/chickpea|garbanzo/i, to:[['white beans',''],['black beans','']]},
  {match:/lentil/i, to:[['black beans',''],['chickpeas','']]},
  {match:/almond butter/i, to:[['peanut butter','K'],['sunflower seed butter','']]},
  {match:/peanut butter/i, to:[['almond butter','N'],['sunflower seed butter','']]},
  {match:/walnut|pecan/i, to:[['pecans','N'],['walnuts','N'],['pumpkin seeds','']]},
  {match:/almonds|cashew|pistachio|mixed nuts/i, to:[['pumpkin seeds',''],['sunflower seeds','']]},
  {match:/avocado oil|olive oil|coconut oil|ghee|butter\b/i, to:[['olive oil',''],['avocado oil','']]},
  {match:/\bavocado\b/i, to:[['olive oil','']]},
  {match:/blueberr|raspberr|blackberr|strawberr/i, to:[['strawberries',''],['raspberries',''],['blueberries','']]},
  {match:/banana/i, to:[['berries',''],['apple','']]},
  {match:/mango|pineapple|peach|pear|apple/i, to:[['berries',''],['orange','']]},
  {match:/zucchini|yellow squash/i, to:[['yellow squash',''],['green beans','']]},
  {match:/mushroom/i, to:[['zucchini',''],['red bell pepper','']]},
  {match:/bell pepper/i, to:[['zucchini',''],['snap peas','']]},
  {match:/broccoli/i, to:[['green beans',''],['cauliflower','']]},
  {match:/cauliflower/i, to:[['broccoli',''],['zucchini','']]},
  {match:/asparagus|green beans|string beans/i, to:[['green beans',''],['broccoli','']]},
  {match:/spinach|kale|arugula|chard/i, to:[['mixed greens',''],['romaine lettuce','']]},
  {match:/brussels/i, to:[['broccoli',''],['green beans','']]},
  {match:/cabbage/i, to:[['shredded carrots',''],['romaine lettuce','']]},
  {match:/tomato/i, to:[['red bell pepper',''],['cucumber','']]},
  {match:/olives/i, to:[['capers',''],['cucumber','']]},
  {match:/onion|shallot|leek/i, to:[['celery',''],['fresh herbs','']]}
];
/* The recipe's name follows the swap: "Herby Lemon Salmon" with trout reads "Herby Lemon Trout". */
var SUB_GENERIC=/^(skinless|boneless|cooked|raw|fresh|fillets?|breasts?|meat|canned|organic|roast|lean|extra-firm|firm|ground|nonfat|plain|whole|milk|\(raw\)|\(.*)$/i;
function subName(name, subs, lower){
  var out=String(name||'');
  (subs||[]).forEach(function(x){
    var fw=String(x[0]).toLowerCase().split(/\s+/).filter(function(w){ return !SUB_GENERIC.test(w) && out.toLowerCase().indexOf(w)>=0; })[0];
    if(!fw) return;
    var tw=String(x[1]).split(/\s+/).filter(function(w){ return !SUB_GENERIC.test(w); }).join(' ') || String(x[1]);
    tw=lower ? tw.toLowerCase() : tw.replace(/\b\w/g,function(c){ return c.toUpperCase(); });
    out=out.replace(new RegExp('\\b'+fw.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b', lower?'gi':'i'), function(m0){ return (lower && m0.charAt(0)!==m0.charAt(0).toLowerCase()) ? tw.charAt(0).toUpperCase()+tw.slice(1) : tw; });
  });
  return out;
}
function subDislikeRx(sel){
  if(!sel) return null;
  if(sel._subDisKey!==sel.dislikes){ sel._subDisKey=sel.dislikes; sel._subDis=(typeof dislikeRx==='function')?dislikeRx(sel.dislikes):null; }
  return sel._subDis;
}
/* The substitute for one food, or null. Used by the recipe filter, recipeIngredients and the lead-protein check. */
function subFor(name, sel){
  var n=String(name||''), DIS=subDislikeRx(sel), blocked=recipeBlocked(sel||{});
  for(var i=0;i<FOOD_SUBSTITUTES.length;i++){
    var s=FOOD_SUBSTITUTES[i]; if(!s.match.test(n)) continue;
    for(var j=0;j<s.to.length;j++){
      var c=s.to[j][0], tg=(s.to[j][1]||'').split(' ').filter(Boolean);
      if(c.toLowerCase()===n.toLowerCase()) continue;
      if(s.match.test(c) && DIS && DIS.test(c)) continue;
      if(tg.some(function(t){ return blocked.indexOf(t)>=0; })) continue;
      if(DIS && DIS.test(c)) continue;
      return c;
    }
    return null;
  }
  return null;
}

/* ===== RAW, COOKED OR DRY (Jayme, Dec 18 2026) =====
   RULE: every portion we print says which weight it is. One shared rule for every tool, recipe, plan,
   prep list and grocery list. States: raw | cooked | dry | drained (canned) | ready to eat | ''.
   '' = a food with no cooked version to confuse it with (fruit, dairy, nuts, oils, bread, powders).
   Recipe ingredients can carry a state from the Dec 12 USDA audit (g[5]); there 'dry' means "not cooked",
   so on meat it means raw. Meats with no state were counted at RAW weight (checked Dec 18 against each
   recipe's protein). Never guess a new one: check which weight the macros used first. */
var ST_SKIP=/\bmilk\b|yogurt|cheese|ricotta|kefir|\bbutter\b|\boils?\b|flour|bread|tortilla|\bwraps?\b|bagel|muffin|cracker|chips|rice cake|granola|powder|protein bar|vinegar|sauce|dressing|broth|stock|juice|\bnuts?\b|almond|cashew|walnut|pecan|peanut|pistachio|\bseeds?\b|hemp|hummus|tahini|mayonnaise|sour cream|applesauce|popcorn|\bwater\b|coconut|\broll\b|cooking spray|ghee|jerky|aminos|olives|avocado|\bpita\b/;
var ST_MEAT=/chicken|turkey|beef|steak|salmon|shrimp|prawn|pork|fish|\bcod\b|tilapia|halibut|haddock|trout|tuna|mahi|crab|scallop|lobster|bison|lamb|venison|sirloin|tenderloin|filet|flank|ribeye|brisket|bacon|prosciutto|\bham\b|sausage/;
var ST_GRAIN=/\brice\b|\boats?\b|oatmeal|quinoa|pasta|rotini|penne|spaghetti(?!.*squash)|noodle|couscous|barley|farro|bulgur|\bgrits\b/;
var ST_BEAN=/lentil|\bbeans?\b|chickpea|garbanzo|edamame|split pea/;
function foodState(name, st){
  var n=String(name||'').toLowerCase(), grain=ST_GRAIN.test(n) && !/cauliflower|zucchini/.test(n);
  if(/hard-boiled/.test(n)) return 'cooked';
  if(/sun-dried/.test(n)) return '';
  if(/egg noodle/.test(n)) return /cooked/.test(n)?'cooked':(st||'dry');
  if(/egg whites?\b/.test(n)) return 'raw';
  if(/^(whole )?eggs?$|egg yolk/.test(n)) return '';
  if(/\bcan\b|\bcanned\b/.test(n) && !/milk|cream/.test(n)) return 'drained';
  if(/pasta/.test(n) && !/sauce/.test(n)) return /cooked/.test(n) ? 'cooked' : (st||'dry');
  if(ST_SKIP.test(n) && !/squash$|squash \(/.test(n)) return '';
  if(/smoked|\bdeli\b|prosciutto|\bham\b|roast (turkey|chicken)|roasted turkey|rotisserie|seitan/.test(n)) return 'ready to eat';
  if(/\(raw\)|\braw\b|sushi/.test(n)) return 'raw';
  if(/uncooked|\bdry\b/.test(n)) return 'dry';
  if(/cooked|boiled|broiled|steamed|shredded chicken|\bbacon\b/.test(n)) return 'cooked';
  if(/sausage/.test(n)) return '';
  if(ST_MEAT.test(n)) return st==='cooked' ? 'cooked' : 'raw';
  if(grain) return st || (/couscous|cream of rice/.test(n) ? 'cooked' : 'dry');
  if(/green beans|string beans|snap/.test(n)) return st==='cooked'?'cooked':'raw';
  if(ST_BEAN.test(n)) return st || 'cooked';
  if(/tofu|tempeh/.test(n)) return st==='cooked'?'cooked':'raw';
  if(/potato|squash|broccoli|cauliflower|spinach|\bpeppers?\b|zucchini|asparagus|mushroom|cabbage|brussels|carrot|onion|shallot|leek|kale|chard|bok choy|bok-choy|parsnip|beet|turnip|eggplant|\bcorn\b|\bpeas\b|plantain|celery|tomato|cucumber|lettuce|greens|arugula|romaine|radish|slaw|sprouts|vegetables?|collard/.test(n)) return st==='cooked'?'cooked':'raw';
  return '';
}
/* Core foods (FOOD_DB): the USDA record each one is counted from says which weight it is. */
function dbState(f){
  if(!f) return '';
  var s=String(f.src||'').toLowerCase(), n=String(f.n||'').toLowerCase();
  if(f.cat==='fat' || f.cat==='fruit') return '';
  if(/canned/.test(n)) return 'drained';
  if(/deli|seitan/.test(n)) return 'ready to eat';
  if(/egg whites/.test(n)) return 'raw';
  if(f.k==='dairy' || f.k==='egg' || ST_SKIP.test(n) && !/squash/.test(n)) return '';
  if(/\bdry\b/.test(s)) return 'dry';
  if(/cooked|boiled|baked|prepared/.test(s)) return 'cooked';
  return /tofu/.test(n) ? 'raw' : '';
}
/* The state of one plan part. New parts carry it (st). Meals saved before Dec 18 don't: recipe parts had a
   section, core foods did not, and bowl parts said "(raw)" in the name. */
function partState(pt){
  if(!pt || pt.u==='taste' || pt.u==='out' || pt.shake) return '';
  if(pt.veg) return 'raw';
  if(pt.sv) return pt.st||'';
  if(/\(raw\)/.test(String(pt.n))) return 'raw';
  var f=foodByName(pt.n);
  if(f && !pt.sec && !pt.recipe) return dbState(f);
  if(!pt.sec && !pt.recipe && (FOOD_DB.veg||[]).indexOf(pt.n)>=0) return 'raw';
  return foodState(pt.n, pt.st);
}
/* The food's name without a state word that the label already says. */
function stateName(n){ return String(n).replace(/\s*\((raw|cooked|dry|cooked\/canned)\)/ig,'').replace(/,\s*(raw|cooked|dry)\b(?=[^()]*$)/i,'').replace(/, Cooked(?=[,)])/,'').replace(/^(cooked|dry) (?!roast)/i,''); }
function stateTag(st){ return st ? ' ('+st+')' : ''; }
/* Cooked weight per 1 of dry. The same ratios the buying amounts use. */
function dryRatio(n){
  n=String(n||'').toLowerCase(); if(!(ST_GRAIN.test(n)||/lentil/.test(n)) || /cream of rice|cauliflower/.test(n)) return 0;
  return /wild/.test(n)?3 : /brown rice/.test(n)&&!/pasta/.test(n)?3.2 : /rice/.test(n)&&!/pasta|noodle/.test(n)?2.6 : /quinoa/.test(n)?3.3 : /couscous/.test(n)?2.7 : /barley/.test(n)?2.75 : /lentil/.test(n)&&!/pasta/.test(n)?2.6 : /pasta|rotini|penne|spaghetti|noodle/.test(n)?2.5 : 0;
}
/* Grams as counted -> the weight you put on the scale and buy: meat raw, grains dry. */
function shopGrams(name, st, g){
  var n=String(name||'').toLowerCase();
  if(st==='cooked' && ST_MEAT.test(n) && !/bacon|shredded chicken/.test(n)) return {g:g/RAWCOOK_YIELD, st:'raw'};
  var r=st==='cooked' ? dryRatio(n) : 0;
  return r ? {g:g/r, st:'dry'} : {g:g, st:st};
}
/* What a meal card prints. Meat leads with raw and gives cooked under it. Cooked grains give dry under them. */
function weighView(name, st, g){
  var n=String(name||'').toLowerCase(), meat=ST_MEAT.test(n) && !/bacon|shredded chicken/.test(n);
  if(meat && st==='cooked') return {g:g/RAWCOOK_YIELD, st:'raw', g2:g, st2:'cooked'};
  if(meat && st==='raw')    return {g:g, st:'raw', g2:g*RAWCOOK_YIELD, st2:'cooked'};
  var r=dryRatio(n);
  if(r && st==='cooked') return {g:g, st:'cooked', g2:g/r, st2:'dry'};
  if(r && st==='dry')    return {g:g, st:'dry', g2:g*r, st2:'cooked'};
  return {g:g, st:st};
}
/* Grams of a plan part on the same basis FOOD_DB counts that food (so a swap compares like with like). */
function dbGrams(pt, g){
  var f=foodByName(pt.n), a=partState(pt), b=dbState(f);
  if(!f || a===b) return g;
  if(a==='raw' && b==='cooked' && ST_MEAT.test(f.n)) return g*RAWCOOK_YIELD;
  var r=dryRatio(f.n); if(r && a==='dry' && b==='cooked') return g*r;
  return g;
}

/* RECIPE WEIGHTS. Recipes were written in cups, spoons and pieces; they print in ounces (meat, fish)
   and grams (everything else). Gram weights are USDA household measures. Seasonings with no real
   calories print by name only; the recipe's own macros never change. */
var RECIPE_UNIT_G={
  cup:{'brewed coffee, cooled':240,'coconut milk':226,'cottage cheese':226,'milk':244,'unsweetened almond milk':240,'unsweetened oat milk':240,'vegetable stock':240},
  tbsp:{'almond butter':16,'sunflower seed butter':16,'blueberries':9,'butter':14,'chia seeds':12,'chickpeas':10,'cilantro':1,'coconut oil':13.6,'olive oil':13.5,
        'crumbled feta':9,'dairy-free cheese':7,'dried blueberries':10,'flour':8,'gluten-free flour':8,'grated Parmesan':5,'green onion':6,'maple syrup':20,'mayonnaise':14,'mint':2,
        'nonfat Greek yogurt':17,'dairy-free Greek-style yogurt':17,'parsley':4,'peanut butter':16,'red bell pepper':9,'red onion':10,'ricotta':15,'rolled oats':5,
        'certified gluten-free oats':5,'shredded cheddar':7,'unsweetened almond milk':15,'unsweetened oat milk':15},
  tsp:{'chia seeds':4,'chives':1,'coconut oil':4.5,'olive oil':4.5,'hemp seeds':3,'maple syrup':7,'red pesto':5,'cacao nibs':2.5,'balsamic glaze':7},
  each:{'avocado':136,'banana':118,'basil leaves':0.5,'bell pepper':119,'black olives':4.4,'celery stick':40,'cherry tomatoes':17,'corn cob':90,
        'cucumber':300,'green onion':15,'kalamata olives':4,'kiwi':69,'leek':89,'onion':110,'radishes':4.5,'red bell pepper':119,'red onion':110,
        'shallot':44,'small onion':70,'small red onion':70,'sun-dried tomatoes':2,'tomato':123,'zucchini':196,'egg whites':33},
  slice:{'bacon':8,'bacon medallions':12,'turkey bacon':15,'prosciutto':14},
  scoop:30, handful:30
};
/* HOUSEHOLD WEIGHTS for the full recipe library (Dec 18 2026). Until now any food missing from the list
   above was weighed as water (240 g a cup, 15 g a tablespoon), so half a cup of oats printed 120 g instead
   of 40 g. Grams per cup from USDA SR Legacy household measures; c2 = cooked cup. First match wins.
   A food with no match keeps its cup or spoon. We never print a made-up gram weight. */
var RECIPE_CUP_G=[
  [/flour tortilla|crackers|chips/i,0],
  [/almond flour/i,96],[/coconut flour/i,112],[/oat flour/i,104],[/chickpea flour/i,92],[/buckwheat/i,120],[/tapioca|cassava flour$/i,120],[/whole wheat flour/i,120],[/panko/i,60],[/bread crumbs/i,108],
  [/steel cut/i,160],[/\boats\b|oatmeal/i,81,234],[/grits/i,156],
  [/wild rice/i,160,164],[/rice noodle/i,0,176],[/egg noodle/i,38,160],[/spaghetti\/marinara/i,250],[/spaghetti$/i,91,140],[/brown rice$/i,185,202],[/riced cauliflower/i,107],[/rice vinegar/i,239],[/\brice\b/i,185,158],
  [/quinoa/i,170,185],[/couscous/i,173,157],[/lentils/i,192,198],[/split peas/i,197,196],
  [/whole pod edamame/i,0],[/edamame/i,155],[/navy beans|cannellini|great northern|white beans/i,180],[/kidney beans/i,177],[/black beans/i,172],[/chickpeas|garbanzo/i,164],[/green (string )?beans/i,100],[/hummus/i,246],[/tempeh/i,166],
  [/almond butter|peanut butter|cashew butter|seed butter/i,256],[/slivered almonds/i,108],[/sliced almonds/i,92],[/almond milk yogurt|coconut (milk )?yogurt/i,240],[/(almond|oat|coconut) milk|coconut water|\bmilk\b|kefir/i,240],[/coconut cream/i,240],[/coconut oil|olive oil|avocado oil$|sesame oil|ghee/i,218],[/shredded coconut/i,80],[/coconut aminos/i,240],
  [/almonds/i,143],[/walnuts/i,117],[/pecans/i,109],[/cashew/i,137],[/pistachio/i,123],[/macadamia/i,134],[/pine nuts/i,135],[/peanuts in shell/i,0],[/mixed nuts/i,137],[/peanuts/i,146],
  [/chia/i,192],[/hemp/i,160],[/flaxseed meal/i,112],[/flax/i,165],[/pumpkin seeds/i,129],[/sunflower/i,128],[/sesame seeds/i,144],[/poppy/i,141],[/tahini/i,240],
  [/mayonnaise/i,224],[/dressing|buffalo sauce/i,240],[/sour cream/i,230],[/heavy cream/i,238],[/cream cheese/i,232],[/^butter$/i,227],
  [/cottage cheese/i,226],[/ricotta/i,246],[/yogurt/i,240],[/feta|queso fresco/i,150],[/parmesan/i,100],[/(cheddar|mozzarella|mexican|gruyere)/i,113],[/goat cheese|brie/i,144],
  [/frozen strawberries/i,149],[/strawberries/i,152],[/dried.*blueberries/i,160],[/frozen blueberries/i,155],[/blueberries|^berries/i,148],[/raspberries/i,123],[/blackberries/i,147],[/dried cranberries/i,160],[/goji/i,90],[/cherries/i,154],[/grapes/i,151],[/cantaloupe|honeydew/i,165],[/watermelon/i,152],[/mango/i,165],[/pineapple/i,165],[/papaya/i,145],[/peaches/i,154],[/pomegranate aril/i,174],[/applesauce/i,244],[/juice|cider/i,244],
  [/broccoli sprouts|alfalfa|microgreens/i,33],[/broccoli slaw|cole slaw|cabbage.*carrots/i,80],[/broccoli/i,91],[/cauliflower/i,107],[/shredded.*cabbage/i,70],[/cabbage/i,89],[/brussels/i,88],[/spinach/i,30],[/arugula/i,20],[/kale/i,21],[/chard/i,36],[/romaine|lettuce|greens/i,47],
  [/(shredded|grated) carrots/i,110],[/carrots/i,128],[/cherry tomatoes/i,149],[/tomatoes/i,180],[/mushrooms/i,70],[/zucchini/i,124],[/summer squash/i,113],[/(butternut|acorn).*squash/i,140],[/cucumber/i,119],[/scallions|green onions/i,100],[/onions?/i,160],[/jalap/i,90],[/peppers?/i,149],[/asparagus/i,134],[/eggplant/i,82],[/snow or sugar/i,63],[/green peas/i,145],[/corn/i,145],[/beets/i,136],[/parsnips/i,133],[/radish/i,116],[/celery/i,101],[/sweet potato/i,133],[/potato/i,150],[/mixed vegetables/i,180],
  [/kalamata|olives/i,135],[/avocado$/i,150],[/parsley/i,60],[/cilantro/i,16],[/basil|mint/i,42],[/rosemary/i,27],[/garlic/i,136],[/ginger/i,96],[/lemon zest/i,96],
  [/rotisserie|shredded chicken/i,140],[/salted cod/i,0],[/egg white/i,243]];
/* Grams for one whole piece (medium, USDA) and one slice. */
var RECIPE_EACH_G=[[/lemon juice|^lemon$/i,48],[/lime juice|^lime$/i,30],[/^avocado$/i,136],[/^bananas?$/i,118],[/apples?$/i,182],[/^pears?$/i,178],[/^peach$/i,150],[/mandarin|tangerine|clementine/i,88],[/^oranges?$/i,131],[/kiwi/i,69],[/^grapefruit$/i,246],[/medjool|^date$/i,24],[/^fig$/i,50],
  [/sweet potato/i,130],[/russet|^potato$/i,213],[/red potato/i,170],[/zucchini/i,196],[/summer squash/i,196],[/cucumber/i,201],[/(young )?green onions?$|scallion/i,15],[/onions?$/i,110],[/shallot/i,44],[/jalapeno|serrano/i,14],[/poblano/i,64],[/(bell|green|sweet) peppers?$|sweet pepper/i,119],
  [/cherry tomatoes/i,17],[/roma/i,62],[/tomatoes$/i,123],[/^carrots$/i,61],[/^celery$/i,40],[/asparagus/i,16],[/^radish$/i,4.5],[/beets?$/i,82],[/kalamata/i,4],[/eggplant/i,458],[/portabella/i,84],[/^egg white$/i,33]];
var RECIPE_SLICE_G=[[/bread/i,40],[/bacon/i,8],[/cheddar|mozzarella|swiss|colby/i,28],[/roast|turkey|chicken/i,28],[/prosciutto/i,14],[/tomato/i,20],[/onion/i,14],[/cucumber/i,7]];
function weighLook(list, name){ for(var i=0;i<list.length;i++) if(list[i][0].test(name)) return list[i]; return null; }
function cupGrams(name, st){ var h=weighLook(RECIPE_CUP_G, name); return h ? ((st==='cooked' && h[2]) || h[1] || 0) : 0; }
var RECIPE_EACH_OZ={'salmon fillet':6,'chicken thigh':4,'shrimp':0.35,'can tuna in water':4};
var RECIPE_EACH_RENAME={'corn cob':'corn kernels','egg whites':'liquid egg whites','chicken thigh':'chicken thigh (raw)','can tuna in water':'canned tuna'};
var RECIPE_CALORIC_PS=/maple syrup|balsamic glaze|cacao nibs|curry paste|brewed coffee|lemon juice/;
function recipeWeigh(q, u, name, sec, st){
  var low=String(name).toLowerCase(), t, h;
  if(sec==='ps' && !RECIPE_CALORIC_PS.test(name)) return [0, 'taste', name];
  if(/cooking spray/.test(low)) return [0, 'taste', name];
  if(u==='lb'){ q=q*16; u='oz'; }
  if(u==='oz') return sec==='mf' ? [q, 'oz', name] : [q*28.35, 'g', name];
  if(u==='g') return [q, 'g', name];
  if(!u){
    if(/whole eggs/.test(name)) return [q, '', name];
    if(/^lemon$|^lime$/.test(name)) return [q*(name==='lemon'?48:30), 'g', name+' juice'];
    if(RECIPE_EACH_OZ[low]) return [q*RECIPE_EACH_OZ[low], 'oz', RECIPE_EACH_RENAME[low]||name];
    var e=RECIPE_UNIT_G.each[low] || ((h=weighLook(RECIPE_EACH_G, name))&&h[1]) || 0;
    if(e && name==='corn cob') return [q, 'ea', 'ear of corn', e];
    if(e && /juice$/.test(low)) return [q*e, 'g', name];
    return e ? [q, 'ea', name, e] : [q, '', name];               // counted produce: "1/2 medium onion (55 g)" 
  }
  if(u==='slice'){
    var sl=RECIPE_UNIT_G.slice[low] || ((h=weighLook(RECIPE_SLICE_G, name))&&h[1]) || 0;
    return sl ? (/bread/.test(low) ? [q, 'ea', name, sl] : [q*sl, 'g', name]) : [q, u, name];
  }
  if(u==='scoop'||u==='handful') return [q*RECIPE_UNIT_G[u], 'g', name];
  if(u==='clove') return [q*3, 'g', name];
  t=RECIPE_UNIT_G[u];
  if(t){
    var per=t[low] || cupGrams(name, st)/({cup:1, tbsp:16, tsp:48}[u]||1);
    return per ? [q*per, 'g', name] : [q, u, name];
  }
  return [q, u, name];
}
var FRAC={0.25:'¼', 0.33:'⅓', 0.5:'½', 0.67:'⅔', 0.75:'¾', 0.13:'⅛'};
function fracText(q){
  var w=Math.floor(q+1e-9), r=Math.round((q-w)*100)/100, f=FRAC[r]||'';
  if(!f && r>0) return String(Math.round(q*100)/100);
  return ((w? String(w):'')+f) || '0';
}
function recipeQty(q, u, name){
  if(u==='taste') return 0;
  if(u==='ea') u='';
  if(u==='g') return q<20 ? Math.max(1, Math.round(q)) : Math.round(q/5)*5;
  if(u==='oz') return q<2 ? Math.max(0.25, Math.round(q*4)/4) : Math.round(q*2)/2;
  if(u==='cup'||u==='tsp') return Math.max(0.25, Math.round(q*4)/4);
  if(u==='tbsp'||u==='scoop'||u==='handful') return Math.max(0.5, Math.round(q*2)/2);
  if(u==='slice'||u==='clove') return Math.max(1, Math.round(q));
  if(/egg|shrimp|tomatoes|olives|radishes|basil|kiwi|chicken thigh|fillet|can tuna|green onion/.test(name)) return Math.max(1, Math.round(q));
  return Math.max(0.25, Math.round(q*4)/4);
}
var RECIPE_DESC={banana:'medium', onion:'medium', 'red onion':'medium', tomato:'medium', 'bell pepper':'medium', 'red bell pepper':'medium',
  zucchini:'medium', cucumber:'medium', leek:'medium', shallot:'medium', avocado:'', kiwi:'', 'egg whites':'large'};
function recipeLine(q, u, name, gpe, st){
  if(u==='taste') return name;
  if(st==null) st=foodState(name);
  var tag=stateTag(st), label=name; if(st) name=stateName(name);
  if(u==='ea'){
    var wt=Math.round(q*(gpe||0)), d=RECIPE_DESC[name]!=null ? RECIPE_DESC[name] : '', nm=name;
    if(q>1 && !/s$/.test(nm)) nm = nm==='ear of corn' ? 'ears of corn' : /ch$|sh$/.test(nm) ? nm+'es' : nm+'s';
    return fracText(q)+' '+(d?d+' ':'')+nm+(wt?' ('+wt+' g'+(st?', '+st:'')+')':tag);
  }
  if(u==='g') return q+' g '+name+tag;
  var t=fracText(q), many=q>1;
  if(!u && /^can /.test(name)) return t+' '+(many?'cans ':'can ')+name.slice(4)+tag;
  if(!u && !many && /eggs$/.test(name)) return t+' '+name.replace(/eggs$/,'egg');
  if(!u) return t+' '+(many && !/s$/.test(name) && !/tuna|zucchini|shrimp|celery stick$|fillet$/.test(name) ? name+'s' : name)+tag;
  if(u==='oz'){   // recipe meats/fish: q is already RAW oz → show raw main + cooked equivalent
    var nmClean=name.replace(/\s*\(raw\)\s*$/i,'').replace(/,\s*raw\s*$/i,'');
    if(ST_MEAT.test(nmClean.toLowerCase()) && st==='raw') return dualOzRaw(q, nmClean);
    if(st==='cooked' && shopGrams(nmClean, st, 1).st==='raw') return dualOzRaw(ozRawFromCooked(q), nmClean);
    return t+' oz '+nmClean+tag;
  }
  var uu=u;
  if(many && (u==='cup'||u==='slice'||u==='clove'||u==='scoop')) uu=u+'s';
  if(many && u==='handful') uu='handfuls';
  return t+' '+uu+' '+name+tag;
}
function recipeOption(r, target, sel, slot){
  var ing=recipeIngredients(r, sel); if(!ing) return null;
  var fam=proteinFamily(r.lead), mine=(sel.protein||[]).filter(function(n){ return proteinFamily(n)===fam; });
  if(mine.length && /ground beef|steak|chicken|turkey/.test(fam) && mine.indexOf(r.lead)<0){
    /* She picked a different cut from the same family (96% ground beef for a lean ground beef recipe):
       name her cut. The macro difference between cuts in one family is small. */
    var keepSubs=ing.subs;
    ing=ing.map(function(g){ return (g[3]==='mf' && proteinFamily(g[2])===fam && !/bacon|prosciutto/.test(g[2])) ? [g[0], g[1], mine[0], g[3], g[4], foodState(mine[0], g[5])] : g; });
    ing.subs=keepSubs;
  }
  var tCal=target.protein*4+target.carbs*4+target.fat*9, tP=target.protein;
  var s=tP/r.m[1];
  if(r.m[0]*s > tCal*1.08) s=Math.max(s*0.95, tCal*1.06/r.m[0]);   // a rich recipe gives a little protein back
  s=Math.max(0.75, Math.min(3, s));
  var tot={kcal:r.m[0]*s, p:r.m[1]*s, c:r.m[2]*s, f:r.m[3]*s};
  var items=[], parts=[];
  ing.forEach(function(g){
    var sc=(g[3]==='ps') ? Math.min(s, 1.5) : s;
    if(g[3]==='vg' && glp1On(sel)) sc*=GLP1.vegFactor;   /* GLP-1: vegetables 20% smaller */
    var q=recipeQty(g[0]*sc, g[1], g[2]);
    if(g[1]!=='taste') items.push(recipeLine(q, g[1], g[2], g[4], g[5]));
    parts.push({n:g[2], units:q, u:g[1], gpe:g[4]||0, whole:!g[1]||g[1]==='ea', sec:RECIPE_SEC[g[3]]||'Fats, nuts and extras', recipe:r.id, st:g[5]||'', sv:1});
  });
  var gap=tCal-tot.kcal;
  if(gap > tCal*0.05 && r.sides && r.sides.length){
    var carbs=safeFoods('carb', sel.style, sel.allergies), picks=sel.carb||[];
    var later=function(f){ return glp1On(sel) && GLP1.carbLater.indexOf(f.n)>=0 && !/vegan|vegetarian/i.test(sel.style||'') ? 2 : 0; };  /* GLP-1: easier sides first */
    var sides=r.sides.map(function(n){ return carbs.filter(function(f){ return f.n===n; })[0]; }).filter(Boolean)
      .sort(function(a,b){ return (later(a)+(picks.indexOf(a.n)>=0?0:1))-(later(b)+(picks.indexOf(b.n)>=0?0:1)); });
    var sf=sides[0];
    if(sf){
      var mm=macrosOf(sf, Math.min(sf.max||2, gap/sf.kcal));
      if(mm.units < minPortion(sf)) mm=macrosOf(sf, minPortion(sf));
      if(tot.kcal+mm.kcal <= tCal*1.10){
        tot.kcal+=mm.kcal; tot.p+=mm.p; tot.c+=mm.c; tot.f+=mm.f;
        items.push('on the side: '+fmtQty(sf, null, mm.units));
        parts.push({n:sf.n, units:mm.units, u:sf.u||'', whole:!!sf.whole, side:true, st:dbState(sf), sv:1});
      }
    }
  }
  if(tot.p < tP*0.95 || Math.abs(tot.kcal-tCal) > tCal*0.10) return null;
  return {items:items, parts:parts, cal:Math.round(tot.kcal), protein:Math.round(tot.p), carbs:Math.round(tot.c), fat:Math.round(tot.f),
          name:subName(r.name, ing.subs), tier:1, recipe:{id:r.id, how:subName(r.how, ing.subs, true), scale:Math.round(s*100)/100, name:r.name},
          subs:(ing.subs||[]).map(function(x){ return {from:x[0], to:x[1]}; })};
}
/* Protein families, so a recipe built on "lean ground beef" counts for someone who picked 96% ground
   beef, and a sirloin recipe counts for someone who picked flank steak. */
var PROTEIN_FAMILY=[
  ['ground beef', /ground beef|lean ground beef/],
  ['steak', /steak|sirloin|filet|ribeye|eye of round/],
  ['chicken', /chicken/],
  ['turkey', /turkey/],
  ['white fish', /white fish|cod|tilapia|halibut/],
  ['salmon', /salmon/], ['tuna', /tuna/], ['shrimp', /shrimp/], ['pork', /pork/],
  ['yogurt', /greek yogurt|yogurt/], ['cottage cheese', /cottage/], ['eggs', /egg/],
  ['protein powder', /protein powder/], ['tofu', /tofu/], ['bison', /bison/]
];
function proteinFamily(n){ n=String(n||'').toLowerCase(); for(var i=0;i<PROTEIN_FAMILY.length;i++){ if(PROTEIN_FAMILY[i][1].test(n)) return PROTEIN_FAMILY[i][0]; } return n; }
/* Order the recipes for a slot: her starred and picked lead proteins first, then a rotation. */
/* Two clients with similar food lists were getting the same meals, because the rotation below was a
   fixed function of the recipe's position in the library. seedOf() mixes in who she is (and an
   optional sel.seed, so a rebuild gives her a different set), which spreads the deck across the
   library instead of always landing on the same handful. (Jayme, 2026-10-02) */
function seedOf(str){
  var h=0, s=String(str||'');
  for(var i=0;i<s.length;i++){ h=(h*31 + s.charCodeAt(i)) % 100000; }
  return h;
}
function recipeCandidates(slotKind, sel, k, used, slotName, seed){
  if(typeof RECIPE_LIBRARY==='undefined') return [];
  var star=(sel.starred||{}).protein||[], picks=sel.protein||[];
  var fams=picks.map(proteinFamily);
  var AL=sel.allergies||[], STY=styleList(sel.style);
  var wantVegan=STY.indexOf('vegan')>=0, wantVeg=wantVegan||STY.indexOf('vegetarian')>=0;
  return RECIPE_LIBRARY.map(function(r, i){ return {r:r, i:i}; }).filter(function(x){ return !x.r.hide; })   /* hide:1 = macros not verified (Dec 12 audit) */
    .filter(function(x){ return x.r.slot===slotKind; })
    /* HARD SAFETY GATE for the Wellness Vault pool (recipes carry authoritative `ax` allergens +
       `v` diet flag from the vault's own tags): never offer a recipe that contains a flagged
       allergen, and respect vegetarian/vegan. The original hand-tuned recipes have no `ax` and keep
       their ingredient-level swap-to-save path below. */
    .filter(function(x){
      if(x.r.ax===undefined) return true;                                   // original recipe -> old path
      if(AL.length){ var ax=x.r.ax||''; for(var a=0;a<AL.length;a++){ if(ax.indexOf(AL[a])>=0) return false; } }
      if(wantVegan && (x.r.v||0)<2) return false;
      if(wantVeg   && (x.r.v||0)<1) return false;
      return true;
    })
    /* EQUIPMENT GATE: never offer a recipe she has no way to cook. */
    .filter(function(x){ return equipOk(x.r, sel.appliances); })
    /* The eleven allergens the tag system never covered, matched on ingredient wording. */
    .filter(function(x){ return ingAllergensOk(x.r, AL); })
    .filter(function(x){ if(!picks.length || fams.indexOf(proteinFamily(x.r.lead))>=0) return true;   // only proteins she eats
      /* ...or a lead she turned off that has a substitute she does eat (turkey for chicken) */
      var DL=subDislikeRx(sel), to=(DL && DL.test(String(x.r.lead))) ? subFor(x.r.lead, sel) : null;
      return !!to && fams.indexOf(proteinFamily(to))>=0; })
    .filter(function(x){ var rx=subDislikeRx(sel);
      /* a food she won't eat no longer drops the recipe when FOOD_SUBSTITUTES has a stand-in */
      return !rx || !(x.r.ing||[]).some(function(g){ return g[4]!=='ps' && rx.test(String(g[2])) && !subFor(g[2], sel); }); })
    .filter(function(x){
      /* strict: no recipe may bring a starch she did not pick */
      if(!sel.strict || !(sel.carb||[]).length) return true;
      var mine=(sel.carb||[]).concat(sel.fruit||[]).map(function(n){ return n.toLowerCase(); });
      var STARCH=/bean|lentil|chickpea|quinoa|rice|pasta|bread|oat|tortilla|couscous|barley|bagel|muffin|cracker|potato|crouton/i;
      return !(x.r.ing||[]).some(function(g){
        if(g[4]!=='cg' && !(g[4]==='pp' && STARCH.test(String(g[2])))) return false;
        var n=String(g[2]).toLowerCase();
        return !mine.some(function(m){ return n.indexOf(m)>=0 || m.indexOf(n)>=0 || n.split(' ').some(function(w){ return m.indexOf(w)>=0 && w.length>3; }); });
      });
    })
    .map(function(x){
      var pref=star.some(function(n){ return proteinFamily(n)===proteinFamily(x.r.lead); }) ? 0 : 1;
      /* Dinner should read like dinner: a cooked meal beats a cold salad at the end of the day. */
      var heat=(slotName==='Dinner') ? (x.r.hot?0:40) : (slotName==='Lunch' && x.r.hot ? 8 : 0);
      var bulk=glp1On(sel) && (x.r.ing||[]).some(function(g){ return /oat|bean|lentil|chickpea|whole.wheat|barley|quinoa|bran/.test(g[2]); }) ? 60 : 0;
      return {r:x.r, score:pref*100 + bulk + heat + (used[x.r.id]?50:0) + ((x.i*7 + k*11 + (seed||0)) % 37)};
    }).sort(function(a,b){ return a.score-b.score; }).map(function(x){ return x.r; });
}

/* PROTEIN BOOSTERS: a short list of real, obvious snacks, each a fixed portion of sourced foods.
   Filtered by eating style and allergies, her own foods first. (Replaces the generated companions,
   which could produce "2.2 oz chicken" as a snack.) */
var PROTEIN_BOOSTERS=[                                   // every one is no-cook: grab, open, combine
  {name:'Greek Yogurt and Berries', parts:[['nonfat Greek yogurt',1],['berries',0.5]]},
  {name:'Turkey and Cheese Roll-Ups', parts:[['deli turkey',3],['cheese',1]]},
  {name:'Protein Shake and a Banana', parts:[['whey protein powder',1],['banana',1]]},
  {name:'Cottage Cheese and Pineapple', parts:[['low-fat cottage cheese',0.75],['pineapple',0.5]]},
  {name:'Beef Jerky and an Apple', parts:[['beef jerky',1.5],['apple',1]]},
  {name:'Tuna and Hummus Cup', parts:[['canned tuna',4],['hummus',2]]},
  {name:'Greek Yogurt and Granola', parts:[['2% Greek yogurt',0.75],['granola',0.25]]},
  {name:'Turkey and Rice Cakes', parts:[['deli turkey',3],['rice cakes',2]]},
  {name:'Plant Protein Shake and a Banana', parts:[['plant protein powder',1],['banana',1]]},
  {name:'Store-Bought Hard-Boiled Eggs', parts:[['whole eggs',3]]}
];
function foodByName(n){ var h=(typeof swapFind==='function')?swapFind(n):null; return h?h.food:null; }

/* ===== EATING-STYLE + ALLERGY FILTERING =====
   style is a lowercase string like "vegan" / "vegetarian" / "pescatarian" / "no red meat".
   Vegetarian leans on DAIRY + EGGS. Vegan has to lean on tofu, tempeh, seitan, edamame and
   plant protein. Pescatarian leans on FISH + EGGS. That is handled by `k` here, not by copy. */
var STYLE_KINDS={
  vegan:        ["plant"],
  vegetarian:   ["plant","dairy","egg"],
  pescatarian:  ["plant","dairy","egg","fish","shellfish"]
};
/* Style can be more than one rule: "no red meat, no pork" is a common pair. */
function styleList(style){ return String(style||'').toLowerCase().split(/\s*[,|/]+\s*| and /).map(function(x){ return x.trim(); }).filter(Boolean); }
function allowsFood(f, style, allergies){
  var ss=styleList(style);
  for(var k=0;k<ss.length;k++){
    var kinds=STYLE_KINDS[ss[k]];
    if(kinds && kinds.indexOf(f.k||'plant')<0) return false;
    if(ss[k]==='no red meat' && f.sub==='redmeat') return false;
    if(ss[k]==='no pork'     && f.sub==='pork')    return false;
  }
  var al=allergies||[];
  for(var i=0;i<(f.a||[]).length;i++){ if(al.indexOf(f.a[i])>=0) return false; }
  return true;
}
/* The safe list for one macro category. Never returns empty: if the filters wipe everything out,
   it hands back the plant-only foods so the caller shows food rather than a blank plan. */
function safeFoods(cat, style, allergies){
  var base=(cat==='carb') ? (FOOD_DB.carb||[]).concat(FOOD_DB.fruit||[]) : (FOOD_DB[cat]||[]);   // fruit is picked separately, eaten as a carb
  var list=base.filter(function(f){ return allowsFood(f, style, allergies); });
  if(list.length) return list;
  return base.filter(function(f){ return (f.k||'plant')==='plant'; });
}

/* Units that never take an "s" (abbreviations), and pluralising only the FIRST word so
   "cup dry" becomes "cups dry", never "cup drys". */
var NO_PLURAL={oz:1,tbsp:1,tsp:1,g:1,ml:1};
function pluralUnit(u, q){
  if(!u) return '';
  if(q===1) return u;
  var parts=String(u).split(' ');
  if(NO_PLURAL[parts[0]]) return u;
  parts[0]=parts[0]+'s';
  return parts.join(' ');
}

/* How many units of this food it takes to hit targetG (unrounded). */
function unitsFor(f, targetG){ var u=targetG/f.g; return isFinite(u)?u:0; }

/* The unit count fmtQty will actually PRINT. Macros are computed from this, never from the raw
   figure, so the numbers on the card describe the portion the member is actually served. */
function displayUnits(f, units){
  if(!isFinite(units)||units<=0.1) units=0.5;
  /* Round DOWN to the nearest measurable step. Rounding to nearest biases every food upward, and
     across three macros and three meals that compounded into a day 10-15% over target. Under is
     the safer direction: the uncounted produce sits on top of this anyway. */
  /* Whole items (scoops, eggs, bananas) round down unless they are at least three-quarters of the way
     to the next one. Pure floor turned 1.9 scoops of protein into 1 and left vegan breakfasts ~35% short. */
  if(f.whole) return Math.max(1, Math.floor(units+0.25+1e-9));
  if(f.u==="g") return units<20 ? Math.max(1, Math.round(units)) : Math.round(units/5)*5;   // grams: to the gram when small, else to 5
  if(f.u==="oz") return Math.max(0.5, Math.floor(units*10+1e-9)/10);
  return Math.max(0.25, Math.floor(units*4+1e-9)/4);
}
/* The smallest portion that reads as real food. A meal never lists "0.5 oz chicken" or "0.25 tbsp
   seeds": a fragment like that is rounding noise, not a portion anyone plates (Jayme, 2026-09-16). */
function minPortion(f){
  var u=f.u||'';
  if(u==='g'){
    if(f.cat==='fat') return /oil|butter/.test(f.n) ? 5 : 10;
    if(/protein powder/.test(f.n)) return 25;
    if(f.cat==='protein') return 100;                              // yogurt, cottage cheese, egg whites
    if(f.cat==='fruit') return 50;
    return 40;                                                     // carbs
  }
  if(u==='oz') return (f.n==='cheese') ? 1 : 3;
  if(u==='cup') return 0.5;
  if(u==='cup dry') return 0.25;
  if(u==='tbsp') return 1;
  if(u==='scoop' || u==='serving' || u==='slice') return 1;
  if(u==='tortilla') return 2;
  if(f.whole) return /egg whites/.test(f.n) ? 3 : (/eggs/.test(f.n) ? 2 : 1);
  return 0.25;                                                   // avocado and other part-of-a-whole foods
}
/* Real macros for a served portion. This is why calories stopped being an estimate. */
function macrosOf(f, units){
  var u=displayUnits(f, units);
  return {kcal:u*(f.kcal||0), p:u*(f.p||0), c:u*(f.c||0), f:u*(f.f||0), units:u};
}

/* Raw vs cooked (Jayme 2026-09-29): meat and fish are shown RAW (what you weigh before cooking)
   with the cooked equivalent in parentheses — "8 oz chicken breast (raw, ~6 oz cooked)". USDA macros
   are cooked-basis, so ~25% is lost cooking. This is a DISPLAY rule only; macros are unchanged.
   Canned/cured/deli meats are already cooked, so they skip the conversion. */
var RAWCOOK_YIELD=0.75;
function rawCookOK(name, k){
  var n=String(name||'').toLowerCase();
  if(/\bcan\b|canned|deli|prosciutto|bacon|jerky|smoked|cured|lunch meat|pepperoni|rotisserie|hot dog|cooked|pre-?cooked|leftover|roasted/.test(n)) return false;
  if(k && !/meat|fish|shellfish/.test(k)) return false;
  return /chicken|turkey|beef|steak|salmon|shrimp|pork|fish|cod|tilapia|tuna|bison|lamb|ground|tenderloin|thigh|breast|fillet|filet|chop|ribeye|sirloin|round|flank|brisket|scallop/.test(n);
}
function ozRawFromCooked(ck){ return Math.round((ck/RAWCOOK_YIELD)*2)/2; }
function ozCookedFromRaw(rw){ return Math.round((rw*RAWCOOK_YIELD)*2)/2; }
function dualOzRaw(rawOz, name){ return fracText(rawOz)+' oz '+name+' (raw, ~'+fracText(ozCookedFromRaw(rawOz))+' oz cooked)'; }
/* Render a quantity of ONE food. Pass an explicit unit count to override the target-derived one. */
function fmtQty(f, targetG, unitsOverride){
  /* Uses displayUnits, the same rounding the macros are counted from. Before this, the card could
     print "2 bananas" while the calories were counted for 1.5. The printed portion and the counted
     portion must be the same number or the card is lying. */
  var units=(unitsOverride!=null)?unitsOverride:unitsFor(f,targetG);
  var q=displayUnits(f, units), tag=stateTag(dbState(f));
  if(f.desc!=null && f.gpu){                                   // "1 medium banana (118 g)"
    var wt=Math.round(q*f.gpu);
    if(f.n==='grapefruit') return fracText(q/2)+' grapefruit ('+wt+' g)';
    if(f.n==='raisins') return fracText(q)+' mini box'+(q>1?'es':'')+' of raisins ('+wt+' g)';
    var unitWord = f.u && !/^(half|box)$/.test(f.u) && f.n.toLowerCase().indexOf(f.u)<0 ? ' '+pluralUnit(f.u,q) : '';
    var nm = f.n; if(q>1 && !unitWord && !/s$/.test(nm)) nm = /ch$|sh$/.test(nm) ? nm+'es' : nm+'s';
    return fracText(q)+unitWord+' '+(f.desc ? f.desc+' ' : '')+nm+' ('+wt+' g'+(tag?', '+dbState(f):'')+')';
  }  if(f.whole){
    if(f.u && f.n.toLowerCase().indexOf(f.u.toLowerCase())>=0) return q+' '+(q!==1?f.n+'s':f.n);   // "2 corn tortillas", never "2 tortillas corn tortilla"
    if(f.u) return q+' '+pluralUnit(f.u,q)+' '+f.n;
    return q+' '+((q!==1 && !/s$/i.test(f.n)) ? f.n+'s' : f.n);   // "2 bananas", never "2 whole eggss"
  }
  if(f.u==="oz"){ return rawCookOK(f.n, f.k) ? dualOzRaw(ozRawFromCooked(q), f.n) : (q+' oz '+f.n+tag); }   // meat/fish: q is COOKED oz → show raw main
  if(f.u==="g"){ return q+' g '+f.n+tag; }

  return f.u? (q+' '+pluralUnit(f.u,q)+' '+f.n) : (q+' '+f.n);
}

/* Fill a macro target from the client's chosen foods for this meal slot, using up to TWO foods
   so no single food is pushed past a portion a real person would put on a plate.
   Returns { items:[strings], hit:gramsActuallyCovered }. */
function fillMacro(cands, targetG, slot, seed, tierMax, starred, chosen, capScale){
  /* capScale lets a big meal carry bigger portions. A food's max is sized for a normal ~550 kcal
     meal; on "2 meals + a shake" a dinner can be double that, and fixed caps left it short on fat. */
  var cs=(capScale && capScale>1) ? capScale : 1;
  /* The empty return MUST carry zeroed macros. Callers sum .kcal/.p/.c/.f, and an early return
     without them made a meal total NaN whenever its carbs already covered its protein. */
  if(!cands.length || targetG<=0) return {items:[], parts:[], hit:0, short:0, kcal:0, p:0, c:0, f:0};
  var fit=cands.filter(function(f){ return f.slot==='any' || f.slot===slot; });
  if(!fit.length) fit=cands;                                   // they only picked off-slot foods; honour their picks
  /* POWER FOOD SYSTEM RULE: build the plan on TIER 1. Step out to tier 2, then 3, only when
     the member's own picks leave nothing leaner. Teaching them to swap up the tiers and adjust
     their portions for it is what the free Power Food System is FOR.
     tierMax lets a caller deliberately open the ladder (used to get DISTINCT options when the
     tier-1 pool is too thin to produce three different meals). */
  /* A STARRED food is an explicit choice and beats the tier default. If she starred salmon,
     salmon is in her plan; the tier badge is what teaches her the trade. The tier ladder is the
     default for everything she did NOT choose. */
  var isStar=function(f){ return (starred||[]).indexOf(f.n)>=0; };
  var stars=fit.filter(isStar);
  if(tierMax){
    var capped=fit.filter(function(f){ return (f.t||1)<=tierMax || isStar(f); });
    if(capped.length) fit=capped;
  } else {
    var lean=fit.filter(function(f){ return (f.t||1)===1 || isStar(f); });
    if(!lean.length) lean=fit.filter(function(f){ return (f.t||1)<=2 || isStar(f); });
    if(lean.length) fit=lean;
  }
  /* STEP UP A TIER ONLY WHEN THE LEANER FOODS CANNOT PHYSICALLY GET THERE. The Power Food System rule
     is "tier 1 first, then tier 2 when nothing leaner does the job". Measured by capacity: if the
     tier-limited foods at their portion caps cannot reach 90% of the target, open the next tier.
     This is what lets a vegan breakfast reach its protein with tofu instead of stalling at 2 scoops. */
  var capOf=function(list){ return list.slice().map(function(x){ return (x.max||99)*cs*x.g; })
      .sort(function(a,b){return b-a;}).slice(0,4).reduce(function(a,b){return a+b;},0); };
  if(capOf(fit) < targetG*0.9){
    var wider=cands.filter(function(x){ return (x.slot==='any'||x.slot===slot) && fit.indexOf(x)<0; })
                   .sort(function(a,b){ return (a.t||1)-(b.t||1); });
    for(var wi=0; wi<wider.length && capOf(fit) < targetG*0.9; wi++) fit.push(wider[wi]);
  }
  if(stars.length){                                            // never let the tier pass drop a star
    stars.forEach(function(f){ if(fit.indexOf(f)<0) fit.push(f); });
  }
  /* Rank by how much of the target a food can carry WITHOUT exceeding its own portion cap,
     then rotate the starting point by seed so days do not all look identical. */
  /* STARRED FAVOURITES come first. A member stars their top three per category (the ★ TOP
     mechanic from the original Power Food System sheet); those are the foods they actually
     reach for, so the plan is built from them before anything else. */
  var starOf=function(f){ var i=(starred||[]).indexOf(f.n); return i<0?99:i; };
  /* Priority: STARRED first, then anything the member actually CHOSE, then the foods we had to
     add to make the slot work. A top-up must never outrank her own pick. */
  var mine=function(f){ return (!chosen||!chosen.length||chosen.indexOf(f.n)>=0) ? 0 : 1; };
  var ranked=fit.slice().sort(function(a,b){
    var sa=starOf(a), sb=starOf(b);
    if(sa!==sb) return sa-sb;                                  // starred first, in the order starred
    var ma=mine(a), mb=mine(b);
    if(ma!==mb) return ma-mb;                                  // then her own picks, then the fills
    var ca=Math.min(unitsFor(a,targetG),(a.max||99)*cs)*a.g, cb=Math.min(unitsFor(b,targetG),(b.max||99)*cs)*b.g;
    return cb-ca;                                              // then biggest single-food coverage
  });
  var start=seed % ranked.length;
  var order=ranked.slice(start).concat(ranked.slice(0, start));

  /* CHAIN foods until the target is actually met. A single capped food cannot carry a 60g
     protein meal (which is exactly what "2 meals + a shake" asks for), so stopping at one or
     two foods silently under-feeds the day. Cap at three so a meal stays a meal. */
  var picks=[], covered=0, used=0;
  for(var i=0; i<order.length && used<4 && covered < targetG*0.96; i++){
    var f=order[i], need=targetG-covered;
    var du=displayUnits(f, Math.min(unitsFor(f, need), (f.max||99)*cs));
    var adds=du*f.g;
    if(adds <= 0) continue;
    if(used>0 && adds < targetG*0.14) continue;                // too small to be worth listing
    picks.push({f:f, u:du}); covered+=adds; used++;
  }
  if(!picks.length){                                           // nothing cleared the bar: take the best one
    var f0=order[0];
    var du0=displayUnits(f0, Math.min(unitsFor(f0, targetG), (f0.max||99)*cs));
    picks.push({f:f0, u:du0}); covered=du0*f0.g;
  }
  /* REAL PORTIONS ONLY. A second food below its minimum folds into the lead food when the lead has
     room; otherwise it is raised to a real portion. A lead food below its minimum is raised too. */
  for(var q=picks.length-1; q>=1; q--){
    var sm=picks[q], mn=minPortion(sm.f);
    if(sm.u >= mn-1e-9) continue;
    var lead=picks[0], room=(lead.f.max||99)*cs - lead.u, add=sm.u*sm.f.g/lead.f.g;
    if(add <= room+1e-9){ lead.u=displayUnits(lead.f, lead.u+add); picks.splice(q,1); }
    else sm.u=mn;
  }
  if(picks[0].u < minPortion(picks[0].f)-1e-9) picks[0].u=minPortion(picks[0].f);
  covered=picks.reduce(function(a,pk){ return a+pk.u*pk.f.g; }, 0);
  /* SHORT BY A WHOLE UNIT. When the only food left comes in whole units (a scoop, an egg), rounding
     can leave the target well short with nothing else to add: 1.7 scoops of protein became 1 and
     vegan breakfasts landed ~35% under. If one more unit lands closer to the target, add it. */
  if(covered < targetG*0.9){
    for(var j=picks.length-1; j>=0; j--){
      var pk=picks[j];
      if(!pk.f.whole || pk.u+1 > (pk.f.max||99)*cs) continue;
      /* On a tie, round up: for protein, a few grams over beats a few grams under. */
      if(Math.abs(targetG-(covered+pk.f.g)) <= Math.abs(targetG-covered)){ pk.u+=1; covered+=pk.f.g; }
      break;
    }
  }
  /* STILL MORE THAN 10% SHORT? The leaner tier is too coarse to land (a 22g scoop cannot make 30g),
     so retry one tier up and keep whichever lands closer. Tier 1 still wins whenever it gets there. */
  var curTier=tierMax||1;
  if(covered < targetG*0.9 && curTier < 3){
    var wide=fillMacro(cands, targetG, slot, seed, curTier+1, starred, chosen, capScale);
    if(Math.abs(targetG - wide.hit) < Math.abs(targetG - covered)) return wide;
  }
  var items=[], parts=[], tot={kcal:0,p:0,c:0,f:0};
  picks.forEach(function(pk){
    var m=macrosOf(pk.f, pk.u);
    tot.kcal+=m.kcal; tot.p+=m.p; tot.c+=m.c; tot.f+=m.f;
    items.push(fmtQty(pk.f, null, pk.u));
    parts.push({n:pk.f.n, units:m.units, u:pk.f.u||'', whole:!!pk.f.whole, st:dbState(pk.f), sv:1});   // structured, for shopping + prep
  });
  /* `short` lets a caller say "your food list cannot reach this target" instead of hiding it. */
  return {items:items, parts:parts, hit:Math.round(covered), short:Math.max(0, Math.round(targetG-covered)),
          kcal:Math.round(tot.kcal), p:Math.round(tot.p), c:Math.round(tot.c), f:Math.round(tot.f)};
}

/* Build a meal plan from a client's targets (it.pfs) + selected foods.
   it = {pfs:{calories,protein,carbs,fat}}; sel = {protein:[],carb:[],fat:[],veg:[]}; name = client's name.
   Protein is spread near-evenly (the floor matters every meal); calories/carbs/fat weight toward
   the back of the day, the way people actually eat. */
var MEAL_SPLIT=[
  [{pro:.34,e:.28}],                                            // 1 meal (shouldn't happen, kept safe)
  [{pro:.45,e:.40},{pro:.55,e:.60}],                            // 2 (+ shake): 40/60 (Jayme 2026-12-10)
  [{pro:.33,e:.30},{pro:.33,e:.35},{pro:.34,e:.35}],            // 3: 30/35/35 (Jayme 2026-12-10)
  [{pro:.27,e:.24},{pro:.25,e:.26},{pro:.30,e:.34},{pro:.18,e:.16}],
  [{pro:.22,e:.20},{pro:.20,e:.21},{pro:.26,e:.29},{pro:.16,e:.15},{pro:.16,e:.15}]
];
/* CUSTOM MEAL SPLIT (Jayme 2026-10-29). The automatic split above is the default and it is
   deliberately back-weighted, because that is how people actually eat. A member who already runs
   her own shape (a small breakfast and a big dinner, the Kinobody pattern, a skipped breakfast)
   can set the percentages herself and the plan is built to them instead.
   Her percentages drive PROTEIN as well as calories: the floor is a daily number, not a per-meal
   one, so a 70 percent dinner carries 70 percent of the protein and the floor still lands. */
function mealSplitPct(m, pct){
  var base=MEAL_SPLIT[Math.min(m,5)-1]||MEAL_SPLIT[2];
  if(!pct || !pct.length) return base;
  var p=[], i;
  for(i=0;i<m;i++) p.push(Math.max(0, +pct[i]||0));
  var sum=p.reduce(function(a,b){ return a+b; }, 0);
  if(sum<=0) return base;
  return p.map(function(x){ var sh=x/sum; return {pro:sh, e:sh}; });
}

/* Fruit is its own pick list (sel.fruit) but it is eaten as a carb, so the builders see one carb list. */
function withFruit(sel){
  sel=sel||{};
  if(!sel.fruit || !sel.fruit.length) return sel;
  var out={}; for(var k in sel) out[k]=sel[k];
  out.carb=(sel.carb||[]).concat(sel.fruit.filter(function(n){ return (sel.carb||[]).indexOf(n)<0; }));
  if(sel.starred && sel.starred.fruit){ out.starred={}; for(var k2 in sel.starred) out.starred[k2]=sel.starred[k2];
    out.starred.carb=(sel.starred.carb||[]).concat(sel.starred.fruit); }
  return out;
}
function generateMealPlan(it, sel, days, name){
  sel=withFruit(sel);
  sel=sel||{};
  var p=it.pfs;
  var DIS=dislikeRx(sel.dislikes);   // was referenced below but never defined → generate threw & silently failed
  /* THE MACRO FREEDOM CHOICE (Jayme 2026-09-26). The member picks how many free meals a week they
     want (2 included, up to 4). Every free meal past the 2 included trades ~100 cal/day for that
     week and the plan rebuilds at the lower number, so portions come down with it. Protein NEVER
     moves (macrosFrom holds it and pulls the cut from carbs + fat). Applies in every phase.
     The choice persists so a fresh "build my plan" defaults to what they last chose. */
  /* FLEX CALORIES, two modes (Jayme 2026-10-29). FREE MEALS is the default and works as above.
     CALORIE BANKING is the advanced option: it does not move the ordinary day at all, it
     redistributes the WEEK around it, so the plan is still built on the base day and the banked
     days are reported alongside it. */
  var freedom=null, bank=null;
  if(/^bank/.test(String(sel.flexMode||'').toLowerCase())){
    bank=bankingPlan(it.pfs, sel.banking||{}, it.sex||sel.sex||'');
  } else if(+sel.freeMeals){
    freedom=freedomPlan(it.pfs, +sel.freeMeals, it.sex||sel.sex||'');
    p=freedom.pfs;                                  // protein unchanged; carbs/fat carry the cut
  }
  /* Frequency drives how many meals get built and whether a shake is carved out first.
     sel.frequency is one of FREQUENCY_ORDER; sel.shakeGrams defaults to 30. */
  var S=mealSplit(p, sel.frequency, sel.shakeGrams, sel.shakeCal, sel.mealNames);
  var m=S.meals;
  /* The meals are built from what is LEFT after the shake, so 2 + shake gives two real meals. */
  p={calories:Math.max(0,p.calories-(S.shake?S.shake.calories:0)),
     protein: Math.max(0,p.protein -(S.shake?S.shake.protein :0)),
     carbs:p.carbs, fat:p.fat};
  /* DESSERT RESERVE (Jayme 2026-09-30): set aside N calories a night for dessert — carved from
     carbs + fat only (protein never moves), same idea as the shake. Shows as its own line. */
  var dessertCal=Math.max(0, Math.round(+sel.dessertCal||0));
  if(dessertCal>0){
    dessertCal=Math.min(dessertCal, Math.max(0, Math.round(p.calories*0.5)));   // never more than half the day
    p.calories=Math.max(0, p.calories-dessertCal);
    var cf=p.carbs*4 + p.fat*9;
    if(cf>0){ var dsc=Math.max(0,(cf-dessertCal))/cf; p.carbs=Math.round(p.carbs*dsc); p.fat=Math.round(p.fat*dsc); }
  }
  /* sel.style / sel.allergies are optional. When present they hard-filter BEFORE the member's
     own picks, so an allergen can never survive into a plan. */
  function pick(cat, names){
    var pool=safeFoods(cat, sel.style, sel.allergies);
    var list=pool.filter(function(f){return !names||!names.length||names.indexOf(f.n)>=0;});
    return list.length?list:pool;
  }
  var P=pick('protein',sel.protein), C=pick('carb',sel.carb), F=pick('fat',sel.fat);
  var V=(sel.veg&&sel.veg.length)?sel.veg:FOOD_DB.veg;
  if(DIS){ var vkeep=V.filter(function(v){ return dislikesOk(DIS, v.n||v); }); if(vkeep.length) V=vkeep; }
  var names=S.names;
  var split=mealSplitPct(m, sel.mealPct);
  var out=[];
  /* 4-2-1 framework builds a real day-typed WEEK (7 days) from the schedule; meals lead with
     protein + fruit + veggies, then carbs/fat fill the rest. Macro Freedom keeps the flat build. */
  var sex=it.sex||sel.sex||'';
  var FW421=(sel.framework==='421');
  var SCHED=FW421?sched421(sel.schedule):null;
  var Fr=FW421?pick('fruit', sel.fruit):null;
  var nDays=FW421?7:days;
  for(var d=0;d<nDays;d++){
    /* per-day budget: moderate 100% / low 80% / high 140% cal, protein held (macrosFrom) */
    var dp=p, dtype='mod', dlabel="Day "+(d+1);
    if(FW421){ dtype=SCHED[d]||'mod'; dp=macrosFrom(Math.round(p.calories*FTO_MULT[dtype]), p.protein, sex); dlabel=FTO_DAYS[d]+" · "+FTO_TYPEL[dtype]; }
    var meals=[];
    for(var k=0;k<m;k++){
      var s=split[k]||split[split.length-1];
      /* Slot follows the MEAL NAME, not the index. On "2 + shake" the first meal is Lunch, so
         index 0 is not automatically breakfast and must not be fed breakfast food. */
      var slot=(names[k]==='Breakfast')?'am':'pm';
      var seed=d+k;
      /* PRODUCE LEAD (4-2-1): reserve a fruit serving first, then build carbs/fat around it. */
      var fr=FW421?fruitServing(Fr, seed):null;
      var target={protein:Math.round(dp.protein*s.pro),
                  carbs:Math.max(0, Math.round(dp.carbs*s.e) - (fr?fr.carbs:0)),
                  fat:Math.round(dp.fat*s.e)};
      /* Same meal builder as the /build deck (buildOption), so the dashboard's "Build my meal plan"
         gets the same accuracy fixes instead of a second, older copy of the fill logic. */
      var o=buildOption(P, C, F, V, target, slot, seed, d*m+k, abundanceTier(sel),
                        sel.starred||{}, {protein:sel.protein, carb:sel.carb, fat:sel.fat});
      var mItems=o.items, mCal=o.cal, mCarbs=o.carbs, mParts=(o.parts||[]).slice();
      if(fr){ mItems=o.items.concat([fr.item]); mCal=(o.cal||0)+fr.cal; mCarbs=(o.carbs||0)+fr.carbs;
              if(fr.part) mParts.push(fr.part); }
      /* parts were dropped here before 2026-10-29, which left this path with nothing structured to
         read: no fibre sum, and nothing to hand a shopping or prep list. */
      meals.push({name:names[k]||("Meal "+(k+1)), items:mItems, parts:mParts,
        cal:mCal, protein:o.protein, carbs:mCarbs, fat:o.fat});
    }
    /* The shake is its own slot, always last, so its protein is never double-counted. */
    if(S.shake) meals.push({name:"Protein shake", shake:true,
      items:[S.shake.protein+"g protein shake"],
      cal:S.shake.calories, protein:S.shake.protein, carbs:0, fat:0});
    if(dessertCal>0) meals.push({name:"Dessert", dessert:true,
      items:["~"+dessertCal+" cal for dessert — your choice"],
      cal:dessertCal, protein:0, carbs:Math.round(dessertCal*0.55/4), fat:Math.round(dessertCal*0.45/9)});
    out.push({day:d+1,label:dlabel,type:dtype,meals:meals});
  }
  var nm=name?(String(name).split(' ')[0]+"'s"):"Your";
  /* The three produce numbers and the fibre that falls out of them, reported not prescribed. */
  var psplit=produceSplit(it.pfs.calories, it.track||sel.phase||'Lean', sel);
  var fibActual=fiberOfPlan({days:out});
  return {title:nm+" meal plan", frequency:S.frequency, label:S.label,
    note:"Built from your favorites. Swap any food and regenerate anytime.", days:out,
    banking: bank,
    abundance: abundanceMode(sel),
    mealPct: (sel.mealPct && sel.mealPct.length) ? sel.mealPct.slice(0, m) : null,
    appliances: (sel.appliances && sel.appliances.length) ? sel.appliances.slice() : null,
    produce: psplit,
    fiber: {perDay:fibActual, target:psplit.target, fromProduce:psplit.fiberProduce,
            fromRest:Math.max(0, fibActual-psplit.fiberProduce), meets:fibActual>=psplit.target},
    freeMeals: freedom?freedom.freeMeals:(+sel.freeMeals?+sel.freeMeals:0),
    framework: (sel.framework==='421'?'421':'macro'),
    schedule: SCHED,
    dessertCal: dessertCal,
    freedom: freedom?{freeMeals:freedom.freeMeals, extra:freedom.extra, cut:freedom.cut, base:freedom.base,
                      mealCal:MACRO_FREEDOM.mealCal, included:MACRO_FREEDOM.included, rules:freedom.rules} : null};
}

/* ═══════════════════════════════════════════════════════════════════════════
   OPTIONS PER SLOT — the delivered meal plan (LOCKED 2026-09-01)
   Replaces "14 prescribed days". A member gets a SEVEN-DAY plan built from a
   small deck of interchangeable options: 3 breakfasts, 3 lunches, 3 dinners,
   plus 3 companions. Every option inside a slot is built to the SAME per-meal
   target, which is what makes them swappable without doing any maths.
   Fewer decisions, less repetition, and "build new meal plan" deals a fresh deck.
   ═══════════════════════════════════════════════════════════════════════════ */
var PLAN_DAYS=7;                 // the plan covers a week
var OPTIONS_PER_SLOT=3;          // 3 interchangeable options in every meal slot
var COMPANIONS_PER_PLAN=3;       // snacks + protein boosters

/* Build one option to a given macro target. slot = am|pm, seed rotates the food choice. */
function buildOption(P, C, F, V, target, slot, seed, vegIndex, tierMax, star, chose){
  star=star||{}; chose=chose||{};
  /* SEQUENTIAL FILL, crediting what has already been delivered. Protein foods carry fat, carb
     foods carry protein. Filling each macro independently double-counts the day and was the
     reason a "1,950 calorie" plan actually came to 2,600. Protein goes first because protein is
     the anchor; carbs and fat then only make up what is genuinely still missing. */
  /* FILL ORDER: carbs, then fat, then PROTEIN LAST. Protein is the anchor and has to land exact,
     so it goes last and absorbs whatever the carb and fat foods already contributed. Oats carry
     10g of protein a cup; filling protein first and carbs second put that 10g on top of a target
     that was already met. Display order is still protein-first, because that is how you plate. */
  var EMPTY={items:[], hit:0, kcal:0, p:0, c:0, f:0};
  var rCarb=EMPTY, rFat=EMPTY, rPro=EMPTY;
  /* Every food carries all three macros, so the three fills depend on each other. Iterate to a
     fixed point: three passes is enough to converge and it costs nothing. Protein resolves LAST
     inside each pass because protein is the anchor and has to land exact. */
  /* Each pass is a complete meal. Passes do not always settle (swapping one food changes what the
     others need), so the LAST pass is not necessarily the most accurate one. Score every pass and
     keep the best: calorie distance from the meal target, with protein under 95% of its target
     treated as the worst miss, because protein is the anchor. */
  var tCal=target.protein*4 + target.carbs*4 + target.fat*9;
  var capScale=Math.min(1.6, Math.max(1, tCal/700));
  /* Beans, lentils, chickpeas and peas count twice: as the carb AND as a big share of the protein.
     With a real protein serving on the plate as well, that pushed protein past 120% of target.
     So each meal is also tried with only the lower-protein carbs (potatoes, rice, oats, fruit), and
     the scoring below keeps whichever version lands closest. Her beans still show up in the
     options where they fit; they just stop doubling the protein. */
  var pools=[C];
  var lowP=C.filter(function(f){ return !((f.p||0) >= 0.3*Math.max(1, f.c||0)); });
  if(lowP.length && lowP.length < C.length) pools.push(lowP);
  var best=null;
  for(var pi=0; pi<pools.length; pi++){
    var CC=pools[pi];
    rCarb=EMPTY; rFat=EMPTY; rPro=EMPTY;
    /* Each pass is a complete meal. Passes do not always settle (swapping one food changes what the
       others need), so the LAST pass is not necessarily the most accurate one. Score every pass and
       keep the best: calorie distance from the meal target, with protein under 95% of its target
       treated as the worst miss (protein is the anchor) and protein well over target also penalised. */
    for(var pass=0; pass<6; pass++){
      /* Credit carbs from BOTH other fills. Fat foods carry real carbs (a whole avocado is 13g, chia
         5g a tablespoon) and leaving rFat.c out put carbs over target in 94% of meals. */
      var carbNeed=Math.max(0, target.carbs - rPro.c - rFat.c);
      rCarb=fillMacro(CC, carbNeed, slot, seed, tierMax, star.carb, chose.carb, capScale);
      var fatNeed=Math.max(0, target.fat - rPro.f - rCarb.f);
      /* If the meal already carries its fat, do not bolt oil onto it just to fill a line. */
      rFat=(fatNeed >= Math.max(3, target.fat*0.15))
        ? fillMacro(F, fatNeed, slot, seed+1, tierMax, star.fat, chose.fat, capScale) : EMPTY;
      /* PROTEIN ANCHOR FLOOR. Crediting all the protein in beans shrank the actual protein food to a
         garnish ("0.7 oz ground turkey") in a third of meals. The protein food always carries at
         least half the meal's protein target, so every plate still starts with protein. */
      var proNeed=Math.max(target.protein*0.5, target.protein - rCarb.p - rFat.p);
      rPro=fillMacro(P, proNeed, slot, seed, tierMax, star.protein, chose.protein, capScale);
      if(pass>0){
        var cal=rPro.kcal+rCarb.kcal+rFat.kcal, pro=rPro.p+rCarb.p+rFat.p;
        var pr=pro/Math.max(1,target.protein);
        var score=Math.abs(cal-tCal)/Math.max(1,tCal)
                + 3*Math.max(0, 0.95 - pr)
                + 1*Math.max(0, pr - 1.10);
        if(!best || score < best.score - 1e-9) best={score:score, rPro:rPro, rCarb:rCarb, rFat:rFat};
      }
    }
  }
  rPro=best.rPro; rCarb=best.rCarb; rFat=best.rFat;
  var items=rPro.items.concat(rCarb.items, rFat.items);
  var parts=(rPro.parts||[]).concat(rCarb.parts||[], rFat.parts||[]);
  if(V && V.length){
    var vn=V[vegIndex%V.length], vc=(slot==='am'?1:1.5)*(V.scale||1), vg=vegGrams(vn, vc);
    items.push(vg+' g '+vn+' (raw)');
    parts.push({n:vn, veg:true, cups:vc, grams:vg});
  }
  /* Calories are now SUMMED FROM REAL PER-FOOD VALUES, not inferred as 4/4/9 from the anchor
     macros. Protein foods carry fat, carb foods carry protein, and that is now counted. */
  return {items:items, parts:parts,
          cal:rPro.kcal+rCarb.kcal+rFat.kcal,
          protein:rPro.p+rCarb.p+rFat.p,
          carbs:rPro.c+rCarb.c+rFat.c,
          fat:rPro.f+rCarb.f+rFat.f,
          anchor:{protein:rPro.hit, carbs:rCarb.hit, fat:rFat.hit}};
}

/* SNACKS & PROTEIN BOOSTERS.
   Deliberately protein-forward and small. These are not extra calories bolted on top of the
   target — they are how a member closes a protein gap on a day that came up short, or trades
   part of a meal for something portable. That is the honest job they do. */
var COMPANION_PROTEIN=20;        // grams, the useful size of a protein top-up
function generateCompanions(sel, count, name){
  sel=withFruit(sel||{});
  var want=count||COMPANIONS_PER_PLAN, mine=[].concat(sel.protein||[], sel.carb||[], sel.fat||[]);
  var DIS=dislikeRx(sel.dislikes);   // snacks must honour dislikes too (a removed food can't return as a snack)
  var boost=PROTEIN_BOOSTERS.map(function(b, idx){
    var foods=b.parts.map(function(pt){ var f=foodByName(pt[0]); return {f:f, u:pt[1]*((f&&f.u==='g'&&f.gpu)||1)}; });   // booster portions are written in the old serving units
    if(foods.some(function(x){ return !x.f || !allowsFood(x.f, sel.style, sel.allergies) || !dislikesOk(DIS, x.f.n); })) return null;
    if(!dislikesOk(DIS, b.name)) return null;   // also catch the snack's own name (e.g. a disliked word in the title)
    /* strict: a snack cannot introduce a food she did not pick either */
    if(sel.strict && mine.length && foods.some(function(x){ return mine.indexOf(x.f.n)<0; })) return null;
    var score=idx - 5*foods.filter(function(x){ return mine.indexOf(x.f.n)>=0; }).length;
    return {b:b, foods:foods, score:score};
  }).filter(Boolean).sort(function(a,b){ return a.score-b.score; }).slice(0, want);
  var recipeSnacks=(typeof RECIPE_LIBRARY==='undefined'?[]:RECIPE_LIBRARY).filter(function(r){ return r.slot==='snack' && !r.hide; }).map(function(r){
    if(DIS && (r.ing||[]).some(function(g){ return g[4]!=='ps' && !dislikesOk(DIS, String(g[2])); })) return null;   // no disliked ingredient in a snack recipe
    /* strict: a snack recipe cannot bring a starch she did not pick (white beans in the tuna dip) */
    if(sel.strict && (sel.carb||[]).length){
      var mineC=(sel.carb||[]).concat(sel.fruit||[]).map(function(n){ return n.toLowerCase(); });
      var STARCHY=/bean|lentil|chickpea|quinoa|rice|pasta|bread|oat|tortilla|couscous|barley|bagel|cracker|potato/i;
      var bad=(r.ing||[]).some(function(g){
        var n=String(g[2]).toLowerCase();
        if(g[4]!=='cg' && !STARCHY.test(n)) return false;
        return !mineC.some(function(m){ return n.indexOf(m)>=0 || m.indexOf(n)>=0; });
      });
      if(bad) return null;
    }
    var ing=recipeIngredients(r, sel); if(!ing) return null;
    return {name:r.name, items:ing.filter(function(g){ return g[1]!=='taste'; }).map(function(g){ return recipeLine(recipeQty(g[0], g[1], g[2]), g[1], g[2], g[4], g[5]); }),
            parts:ing.map(function(g){ return {n:g[2], units:recipeQty(g[0], g[1], g[2]), u:g[1], gpe:g[4]||0, whole:!g[1]||g[1]==='ea', sec:RECIPE_SEC[g[3]]||'Fats, nuts and extras', recipe:r.id, st:g[5]||'', sv:1}; }),
            cal:r.m[0], protein:r.m[1], carbs:r.m[2], fat:r.m[3], recipe:{id:r.id, how:r.how, scale:1}};
  }).filter(Boolean);
  if(recipeSnacks.length + boost.length >= Math.min(2, want)){
    var mixed=[];
    for(var mi=0; mixed.length<want && mi<Math.max(recipeSnacks.length, boost.length); mi++){
      if(recipeSnacks[mi] && mixed.length<want) mixed.push(recipeSnacks[mi]);
      if(boost[mi] && mixed.length<want) mixed.push(boost[mi]);
    }
    return mixed.map(function(x){
      if(x.recipe) return x;
      var t={kcal:0,p:0,c:0,f:0}, items=[], parts=[];
      x.foods.forEach(function(fd){ var m=macrosOf(fd.f, fd.u); t.kcal+=m.kcal; t.p+=m.p; t.c+=m.c; t.f+=m.f;
        items.push(fmtQty(fd.f, null, fd.u)); parts.push({n:fd.f.n, units:m.units, u:fd.f.u||'', whole:!!fd.f.whole, st:dbState(fd.f), sv:1}); });
      return {name:x.b.name, items:items, parts:parts, cal:Math.round(t.kcal), protein:Math.round(t.p), carbs:Math.round(t.c), fat:Math.round(t.f)};
    });
  }
  var P=safeFoods('protein', sel.style, sel.allergies),
      C=safeFoods('carb',    sel.style, sel.allergies),
      F=safeFoods('fat',     sel.style, sel.allergies);
  function narrow(pool, picks){ var l=pool.filter(function(f){return !picks||!picks.length||picks.indexOf(f.n)>=0;}); return l.length?l:pool; }
  P=narrow(P, sel.protein); C=narrow(C, sel.carb); F=narrow(F, sel.fat);
  var out=[];
  var star=sel.starred||{};
  for(var i=0;i<(count||COMPANIONS_PER_PLAN);i++){
    var rPro=fillMacro(P, COMPANION_PROTEIN, 'any', i, null, star.protein);
    /* Alternate what rides along: a light carb, then a light fat, then protein on its own. */
    var extra={items:[],hit:0}, kind=i%3;
    if(kind===0) extra=fillMacro(C, 20, 'am', i, null, star.carb);
    else if(kind===1) extra=fillMacro(F, 6, 'any', i, null, star.fat);
    var items=rPro.items.concat(extra.items);
    var carbs=(kind===0)?extra.hit:0, fat=(kind===1)?extra.hit:0;
    out.push({name:(kind===2?'Protein booster':'Snack')+' '+(i+1),
              items:items, parts:(rPro.parts||[]).concat(extra.parts||[]), cal:rPro.kcal+(extra.kcal||0),
              protein:rPro.p+(extra.p||0), carbs:rPro.c+(extra.c||0), fat:rPro.f+(extra.f||0)});
  }
  return out;
}

/* THE deliverable. Returns a 7-day plan expressed as a deck of options.
   it = {pfs:{calories,protein,carbs,fat}}
   sel = {protein:[],carb:[],fat:[],veg:[], style, allergies, frequency, shakeGrams} */
/* GLP-1 SWITCH (Jayme 2026-09-19). On a GLP-1 the appetite is small, so volume becomes the limit.
   The plan keeps protein exactly where it is and makes the rest easier to finish:
   vegetables down 20% and the lower-fiber ones first; carbs lean to rice and potatoes, away from
   oats, whole wheat and beans. Same calories, same protein. Clinical questions go to her provider. */
var GLP1={vegFactor:0.8,
  vegFirst:['zucchini','spinach','green beans','carrots','cucumber','peppers','mushrooms','tomatoes','asparagus'],
  vegLater:['broccoli','cauliflower','cabbage','brussels sprouts','salad greens'],
  carbFirst:['white rice','potatoes','cream of rice','sweet potato','sourdough','bagel','English muffin','rice cakes','couscous','white pasta','corn tortilla','flour tortilla','butternut squash'],
  carbLater:['oats','whole-wheat bread','whole-wheat pasta','barley','lentils','black beans','pinto beans','kidney beans','chickpeas','green peas','quinoa','brown rice','granola','popcorn','corn'],
  changes:[['Protein stays where it is','It is the most important number in your plan, so every meal starts with it.'],
    ['Vegetables 20% smaller','The easier ones come first: zucchini, spinach, green beans, carrots, cucumber and peppers ahead of broccoli, cauliflower, cabbage and brussels sprouts.'],
    ['Easier carbs','White rice, potatoes, cream of rice and sourdough ahead of oats, whole wheat and beans. Same calories, less bulk.'],  /* generic; glp1Changes() rewrites this for the client's own foods */
    ['Protein first on the plate','Eat the protein first, then the rest. If you cannot finish a meal, the protein is the part that matters.'],
    ['Smaller meals are fine','If a meal is too much, split it in two and eat the second half an hour or two later.'],
    ['Your shake counts','On a low-appetite day, drinking protein is easier than chewing it.'],
    ['Water through the day','Sip it between meals, not only at them.']],
  provider:'Anything about your medication, including your dose, goes to your prescribing provider. This plan is the food side.'};
/* The two food lines above name example foods, and a client who cannot eat them should not be told to.
   glp1Changes() rewrites those two tiles from the carbs and vegetables SHE actually picked, so a
   gluten-free client stops being pointed at sourdough. Everything else is unchanged.
   (Tim Downey build, 2026-10-07.) */
function glp1Changes(sel){
  sel=sel||{};
  var mine=function(list, pool){
    var have=(pool||[]).map(function(x){ return String(x).toLowerCase(); });
    return list.filter(function(f){ return have.indexOf(f)>=0; });
  };
  var cF=mine(GLP1.carbFirst, sel.carb), cL=mine(GLP1.carbLater, sel.carb);
  var vF=mine(GLP1.vegFirst, sel.veg),   vL=mine(GLP1.vegLater, sel.veg);
  var list=function(a,n){ a=a.slice(0,n||4); return a.length<2 ? (a[0]||'') : a.slice(0,-1).join(', ')+' and '+a[a.length-1]; };
  return GLP1.changes.map(function(row){
    if(row[0]==='Easier carbs' && cF.length){
      return [row[0], cF.length&&cL.length
        ? 'Your '+list(cF)+' come ahead of '+list(cL)+'. Same calories, less bulk.'
        : 'Your easier carbs come first: '+list(cF)+'. Same calories, less bulk.'];
    }
    if(row[0]==='Vegetables 20% smaller' && vF.length){
      return [row[0], cLvegLine(vF, vL, list)];
    }
    return row;
  });
}
function cLvegLine(vF, vL, list){
  return vL.length ? 'The easier ones come first: '+list(vF,6)+' ahead of '+list(vL,4)+'.'
                   : 'The easier ones come first: '+list(vF,6)+'.';
}
/* Read the GLP-1 answer from an intake row, whatever the column is called ('on', 'On one now', 'Yes'). */
function glp1FromIntake(row){ row=row||{}; var v=row.glp1||row['GLP-1']||row['GLP1']||row['Glp1']||row['GLP-1 status']||'';
  if(!v){ var m=String(row.Notes||row.notes||'').match(/GLP-1:\s*(\w+)/i); if(m) v=m[1]; }
  return /^(on|yes|true|1|on one now|currently)/i.test(String(v).trim()) ? 'on' : ''; }
/* DISLIKES (Jayme 2026-09-28). The intake asks "allergies and dislikes" in plain words ("bell peppers
   any color, tomatoes"). Allergies were honoured; dislikes were not, so a disliked food still arrived
   inside a recipe. dislikeRx() turns her words into a matcher used by the food pools, the vegetable
   list and the recipe filter. Seasonings are exempt, or black pepper would disqualify every recipe. */
function dislikeRx(list){
  var terms=(Array.isArray(list)?list:String(list||'').split(/[,|;]/))
    .map(function(x){ return String(x).toLowerCase()
      .replace(/\b(any colou?r|all kinds|of any kind|no |dislikes?|hates?|allergic to)\b/g,'')
      .replace(/\s+(foods?|stuff|dishes|things|anything)$/,'')
      .replace(/[^a-z0-9 ()-]/g,' ').replace(/\s+/g,' ').trim(); })
    .filter(function(x){ return x.length>2; });
  if(!terms.length) return null;
  /* Match her words against the database's spelling: "brussel sprouts" has to find "brussels
     sprouts", and "tomatoes" has to find "tomato". Each word is stemmed and allowed an optional
     plural ending. */
  var pat=terms.map(function(t){
    return t.split(/\s+/).filter(Boolean).map(function(w){
      return w.replace(/(es|s)$/,'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(e?s)?';
    }).join('\\s+');
  }).join('|');
  return new RegExp('\\b('+pat+')', 'i');
}
function dislikesOk(rx, name){ return !rx || !rx.test(String(name||'')); }
function glp1On(sel){ var v=String((sel||{}).glp1||'').toLowerCase(); return v==='on' || v==='yes' || v==='true' || v==='1'; }
function glp1Order(list, first, later){
  var f=function(n){ var a=first.indexOf(n), b=later.indexOf(n); return a>=0 ? a : (b>=0 ? 100+b : 50); };
  return list.slice().sort(function(x,y){ return f(x)-f(y); });
}
/* PRE- AND POST-WORKOUT (Jayme's Dec 10 layout v2 section 3, built Dec 16). 4 meals only. Protein stays even at 25%.
   Carbs 30% before and 30% after training; fat 15% before and 5% after; the other meals share the rest.
   Named by the meal ("Pre-workout" / "Post-workout"). A custom % split always wins over this. */
var WORKOUT_SHARE={'Pre-workout':{c:.30,f:.15}, 'Post-workout':{c:.30,f:.05}};
function workoutShares(names, sel){
  if(!names || names.length!==4 || (sel && sel.mealPct)) return null;
  var tc=0, tf=0, others=0;
  names.forEach(function(n){ var w=WORKOUT_SHARE[n]; if(w){ tc+=w.c; tf+=w.f; } else others++; });
  if(others===names.length) return null;
  return names.map(function(n){ var w=WORKOUT_SHARE[n]; return {p:.25, c:w?w.c:(1-tc)/others, f:w?w.f:(1-tf)/others}; });
}
function generateMealOptions(it, sel, name){
  var p=it.pfs; sel=withFruit(sel||{});
  var GLP=glp1On(sel), DIS=dislikeRx(sel.dislikes);
  var SEED=seedOf(String(name||'') + '|' + (sel.seed||''));   // who she is, so two clients do not get the same deck
  /* Plant-based eaters keep beans, lentils and chickpeas: for them those are protein, not bulk. */
  var LATER=/vegan|vegetarian/i.test(sel.style||'') ? GLP1.carbLater.filter(function(n){ return !/beans|lentils|chickpeas|green peas/.test(n); }) : GLP1.carbLater;
  if(GLP){
    /* her carbs, the easier ones first; the high-fiber ones only if nothing else is left */
    var fruitN=(FOOD_DB.fruit||[]).map(function(f){ return f.n; });
    var cp=(sel.carb||[]), keep=cp.filter(function(n){ return LATER.indexOf(n)<0; });
    if(keep.filter(function(n){ return fruitN.indexOf(n)<0; }).length<2) keep=keep.concat(['white rice','potatoes'].filter(function(n){ return keep.indexOf(n)<0; }));
    sel=Object.assign({}, sel, {carb:glp1Order(cp.length?keep:[], GLP1.carbFirst, LATER)});
  }
  var S=mealSplit(p, sel.frequency, sel.shakeGrams, sel.shakeCal, sel.mealNames);
  /* Meals are built from what is LEFT after the shake is reserved. */
  var base={calories:Math.max(0,p.calories-(S.shake?S.shake.calories:0)),
            protein: Math.max(0,p.protein -(S.shake?S.shake.protein :0)),
            carbs:p.carbs, fat:p.fat};
  /* SLOT GUARDRAIL. Their picks come first, but breakfast has to stay breakfast. If a member
     stars three dinner foods, we do NOT serve steak at 7am — we top the breakfast pool up from
     the safe database so the slot always has real options. Intentional flexibility, not chaos. */
  var addedFoods={};                                           // slot -> [names we had to add]
  function poolFor(cat, picks, slot){
    var all=safeFoods(cat, sel.style, sel.allergies);
    /* STRICT (Jayme 2026-10-02): "build it on white rice and potatoes" has to mean only those. Normally
       a thin list gets topped up from the database so a slot always has options; strict turns that off
       and only falls back if her own picks cannot fill the slot at all. */
    if(sel.strict && picks && picks.length){
      var mineOnly=all.filter(function(f){ return picks.indexOf(f.n)>=0; });
      if(mineOnly.length) all=mineOnly;
    }
    if(DIS){ var keep=all.filter(function(f){ return dislikesOk(DIS, f.n); }); if(keep.length>=3) all=keep; }
    var inSlot=function(f){ return f.slot==='any' || f.slot===slot; };
    var theirs=all.filter(function(f){ return !picks||!picks.length||picks.indexOf(f.n)>=0; });
    var fits=theirs.filter(inSlot);
    if(fits.length>=3) return fits;                            // enough of their own food works here
    var topUp=all.filter(function(f){ return inSlot(f) && fits.indexOf(f)<0; });
    topUp.slice(0,4).forEach(function(f){                      // record only what can actually surface
      (addedFoods[slot]=addedFoods[slot]||[]).push(f.n); });
    return fits.concat(topUp);                                 // their picks first, then sensible fills
  }
  var V=(sel.veg&&sel.veg.length)?sel.veg:FOOD_DB.veg;
  function glpPool(pool){ if(!GLP) return pool; var easy=pool.filter(function(f){ return LATER.indexOf(f.n)<0; }); return easy.length>=2 ? easy : pool; }
  if(GLP){ V=V.map(function(v){ return v.n||v; }); var easy=V.filter(function(n){ return GLP1.vegLater.indexOf(n)<0; });
    V=glp1Order(easy.length>=2 ? easy : V, GLP1.vegFirst, GLP1.vegLater); V.scale=GLP1.vegFactor; }
  var split=mealSplitPct(S.meals, sel.mealPct);
  var n=sel.optionsPerSlot||OPTIONS_PER_SLOT;

  /* 3 MEALS: DINNER LEANS BALANCED (Jayme 2026-12-10). Calories stay on the split. Dinner gives up ~15% of
     its carbs for the same calories in fat, and breakfast + lunch take those carbs back (less fat), so the
     first two meals run carb-led and dinner runs balanced. Not low carb, not high fat. Off with
     sel.carbTiming==='even'. Workout timing is a 4-meal (Done-For-You) feature, never 3. Genetics can
     override this later. */
  var adj=S.names.map(function(){ return {c:0, f:0}; });
  if(S.meals===3 && sel.carbTiming!=='even' && !sel.mealPct){
    var di=S.names.indexOf('Dinner'); if(di<0) di=S.names.length-1;
    var wd=split[di]||split[split.length-1], dc=Math.round(base.carbs*wd.e*0.15);
    adj[di]={c:-dc, f:dc*4/9};
    S.names.forEach(function(nm,k){ if(k!==di) adj[k]={c:dc/2, f:-(dc/2)*4/9}; });
  }
  var usedRecipes={}, WK=workoutShares(S.names, sel);
  var slots=S.names.map(function(nm,k){
    var w=split[k]||split[split.length-1];
    /* The meal's NAME picks its food (Jayme 2026-11-25: members choose which meal is which).
       Breakfast and Snack draw breakfast-style foods; a Snack pulls from the snack recipes. */
    var slot=(nm==='Breakfast'||nm==='Snack'||nm==='Pre-workout')?'am':'pm', rslot=(nm==='Snack')?'snack':slot;
    var target=WK ? {protein:Math.round(base.protein*WK[k].p), carbs:Math.round(base.carbs*WK[k].c), fat:Math.round(base.fat*WK[k].f)} : {protein:Math.round(base.protein*w.pro),
                carbs:Math.max(0,Math.round(base.carbs*w.e+adj[k].c)),
                fat:Math.max(0,Math.round(base.fat*w.e+adj[k].f))};
    /* One day's meal sized around a free meal or a restaurant meal (week view, Dec 16) */
    if(sel.slotTargets && sel.slotTargets[nm]) target=sel.slotTargets[nm];
    /* Options inside a slot must be genuinely DIFFERENT or the deck is a lie. Re-roll the seed
       until the item list is one we have not already produced for this slot. */
    var P=poolFor('protein', sel.protein, slot),
        C=glpPool(poolFor('carb',    sel.carb,    slot)),
        F=poolFor('fat',     sel.fat,     slot);
    /* Around training: lean protein and easy carbs. Beans, lentils and fatty proteins wait for the other meals. */
    var wkMeal=!!(WK && WORKOUT_SHARE[nm]);
    if(wkMeal){
      var leanP=P.filter(function(f){ return (f.f||0) <= 0.15*(f.p||1); }); if(leanP.length>=2) P=leanP;
      var easyC=C.filter(function(f){ return !/beans|lentils|chickpeas|peas|barley|popcorn/.test(f.n); }); if(easyC.length>=2) C=easyC;
    }
    var star=sel.starred||{};
    if(GLP) star=Object.assign({}, star, {carb:glp1Order(sel.carb||[], GLP1.carbFirst, LATER)});
    var chose={protein:sel.protein, carb:sel.carb, fat:sel.fat};
    var options=[], seen={};
    /* NAMED MEALS FIRST. Every template her pools can actually make, ranked by how many of her own
       (and starred) foods it uses, rotated per slot so lunch and dinner do not open on the same meal. */
    /* RECIPES FIRST: the licensed library, portioned to this slot's numbers. */
    /* BASIC vs RECIPE (Jayme 2026-12-10). sel.noRecipes = every meal is a basic Power Food meal (DIY).
       sel.basicSlots = the meal names the member set to Basic (Done-For-You picks per meal). */
    var noRx=sel.noRecipes===true || (Array.isArray(sel.basicSlots) && sel.basicSlots.indexOf(nm)>=0);
    var rc=noRx ? [] : recipeCandidates(rslot, sel, k, usedRecipes, nm, SEED);
    /* RULE (Jayme 2026-09-19): every meal has at least one recipe AND at least one no-cook option.
       Recipes fill first but leave one seat for a no-cook meal unless a recipe is itself no-cook. */
    var hasNoCook=function(){ return options.some(function(o){ return o.nocook; }); };
    rc.filter(function(r){ return !usedRecipes[r.id] || (sel.protein||[]).length===0 && rc.length<=n; }).forEach(function(r){   // no recipe twice in a day; her own foods fill the gap
      if(options.length>=n) return;
      if(options.length>=n-1 && !hasNoCook() && !r.nocook) return;
      var ro=recipeOption(r, target, sel, slot);
      if(!ro) return;
      var key=ro.items.join('|'); if(seen[key]) return;
      ro.nocook=!!r.nocook;
      seen[key]=1; usedRecipes[r.id]=1; options.push(ro);
    });
    if(!noRx && !options.some(function(o){ return o.recipe; })){
      /* Still no recipe (her proteins match none at this meal, like a steak-only list at breakfast):
         any recipe for this meal that her style and allergies allow. */
      var anyR=rc.length ? rc : (typeof RECIPE_LIBRARY!=='undefined' ? RECIPE_LIBRARY.filter(function(r){ return r.slot===rslot && !r.hide; }) : []);
      if(rc.length && !rc.some(function(r){ return recipeOption(r, target, sel, slot); })) anyR=RECIPE_LIBRARY.filter(function(r){ return r.slot===rslot && !r.hide; });
      anyR.some(function(r){
        if(options.length>=n) return true;
        var ro=recipeOption(r, target, sel, slot); if(!ro) return false;
        var key=ro.items.join('|'); if(seen[key]) return false;
        ro.nocook=!!r.nocook; seen[key]=1; options.push(ro); return true;
      });
    }
    var kind=slot, tplMine=[].concat(sel.protein||[], sel.carb||[], sel.fat||[]);
    var starAll=[].concat(star.protein||[], star.carb||[], star.fat||[]);
    var cands=MEAL_TEMPLATES.filter(function(t){ return t.slot===kind; }).map(function(t, ti){
      var tp=tplPool(P, t.protein, sel.protein, star.protein), tc=tplPool(C, t.carb, sel.carb, star.carb), tf=tplPool(F, t.fat||[], sel.fat, star.fat);
      if(t.lead) tp=tp.filter(function(f){ return t.lead.indexOf(f.n)>=0; }).concat(tp.filter(function(f){ return t.lead.indexOf(f.n)<0; }));
      if(!tp.length || !tc.length) return null;
      if(t.lead && t.lead.indexOf(tp[0].n)<0) return null;
      if(t.needs && !t.needs.every(function(nd){ return tc.some(function(f){ return f.n===nd; }); })) return null;
      var names=tp.concat(tc, tf).map(function(f){ return f.n; });
      var hits=names.filter(function(nm2){ return tplMine.indexOf(nm2)>=0; }).length + 2*names.filter(function(nm2){ return starAll.indexOf(nm2)>=0; }).length;
      /* Basic-only lunch and dinner (DIY, Jayme 2026-12-10): with no recipes to fill the seats, the no-cook
         bowls would crowd in. Cooked plates first; a no-cook bowl only if nothing else fits. */
      var ncPen=(noRx && slot==='pm' && t.nocook) ? (t.id==='nc_bowl' ? 1000 : 100) : 0;
      return {t:t, tp:tp, tc:tc, tf:tf, score:-hits*10 + ((ti + k*2) % 7) + ncPen};
    }).filter(Boolean).sort(function(a,b){ return a.score-b.score; });
    var tCalT=target.protein*4+target.carbs*4+target.fat*9;
    var usedTpl={};
    function runTemplates(cands, gates, cap){ gates.forEach(function(gate){ cands.forEach(function(cd, ci){
      if(options.length>=cap) return;
      if((usedTpl[cd.t.id]||0)>=gate[2]) return;
      var t=cd.t, leads=cd.tp.filter(function(f){ return !t.lead || t.lead.indexOf(f.n)>=0; });
      for(var li=0; li<Math.min(3, leads.length) && options.length<n; li++){
        var lead=leads[(li+ci) % leads.length];
        var Pp=[lead].concat(cd.tp.filter(function(f){ return (t.boost||[]).indexOf(f.n)>=0 && f.n!==lead.n; }));
        var need=(t.needs||[]).map(function(nd){ return cd.tc.filter(function(f){ return f.n===nd; })[0]; }).filter(Boolean);
        var rest=cd.tc.filter(function(f){ return need.indexOf(f)<0; });
        var Cp=need.concat(rest.slice((li+ci) % Math.max(1,rest.length)).concat(rest.slice(0,(li+ci) % Math.max(1,rest.length)))).slice(0, t.carbs||1);
        if(!Cp.length) Cp=cd.tc.slice(0,1);
        var Vt=t.veg ? (t.vegs ? V.filter(function(v){ return t.vegs.indexOf(typeof v==='string'?v:v.n)>=0; }) : V) : [];
        if(t.veg && !Vt.length) Vt=V;
        if(V.scale) Vt.scale=V.scale;
        var opt=buildOption(Pp, Cp, cd.tf, Vt, target, slot, ci+li, k+ci+li, 3, star, chose);
        var key=opt.items.join('|');
        if(seen[key] || !opt.items.length) continue;
        var got=(opt.parts||[]).map(function(x){ return x.n; });
        if(t.needs && !t.needs.every(function(nd){ return got.indexOf(nd)>=0; })) continue;
        if(t.lead && !t.lead.some(function(nd){ return got.indexOf(nd)>=0; })) continue;
        if(t.needsAny && !t.needsAny.some(function(nd){ return got.indexOf(nd)>=0; })) continue;
        if(t.minUnits && (opt.parts||[]).some(function(x){ var fx=foodByName(x.n); return t.minUnits[x.n]!=null && x.units < t.minUnits[x.n]*((fx&&fx.u==='g'&&fx.gpu)||1)-1e-9; })) continue;
        var leadPart=(opt.parts||[]).filter(function(x){ return x.n===lead.n; })[0];
        if(!leadPart || (lead.p||0)*leadPart.units < opt.protein*(t.nocook && t.boost ? 0.3 : 0.55)) continue;   // the named protein has to carry the meal
        if(opt.protein < target.protein*gate[0] || Math.abs(opt.cal-tCalT) > tCalT*gate[1]) continue;   // a named meal that misses the numbers is not offered
        seen[key]=1; opt.tier=1; opt.name=mealName(t, opt); opt.nocook=!!t.nocook; options.push(opt); usedTpl[t.id]=(usedTpl[t.id]||0)+1;
        break;                                                     // one version of each meal per pass
      }
    }); }); }
    if(!hasNoCook()){
      /* The no-cook seat draws on every ready-to-eat food her style and allergies allow, her own picks first. */
      var dok=function(f){ return dislikesOk(DIS, f.n); };
      /* strict: the no-cook seat draws from her picks too, not the whole database */
      var strictOnly=function(list, picks){ if(!sel.strict || !picks || !picks.length) return list;
        var mine=list.filter(function(f){ return picks.indexOf(f.n)>=0; }); return mine.length ? mine : list; };
      var wkP=function(f){ return !wkMeal || P.indexOf(f)>=0 || (f.f||0) <= 0.15*(f.p||1); }, wkC=function(f){ return !wkMeal || !/beans|lentils|chickpeas|peas|barley|popcorn/.test(f.n); };
      var Pfull=safeFoods('protein', sel.style, sel.allergies).filter(dok).filter(wkP),
          Cfull=safeFoods('carb', sel.style, sel.allergies).filter(dok).filter(wkC),
          Ffull=safeFoods('fat', sel.style, sel.allergies).filter(dok);
      /* Three passes, each only if the one before produced nothing: her picks, then the easier carbs
         for a GLP-1, then the whole safe list. The no-cook seat is a promise in the document, so it
         outranks strict; strict still wins whenever her own foods can make a cold meal. */
      var Pa=strictOnly(Pfull, sel.protein),
          CaAll=strictOnly(Cfull, (sel.carb||[]).concat(sel.fruit||[])),
          Fa=strictOnly(Ffull, sel.fat);
      [{P:Pa,C:glpPool(CaAll),F:Fa},{P:Pa,C:CaAll,F:Fa},{P:Pfull,C:Cfull,F:Ffull}].forEach(function(pool, pass){
      if(pass && hasNoCook()) return;
      var Ca=pool.C; Pa=pool.P; Fa=pool.F;
      var rawV=(V.filter(function(v){ return RAW_VEG.indexOf(v)>=0; }).length ? V.filter(function(v){ return RAW_VEG.indexOf(v)>=0; }) : RAW_VEG);
      /* Basic-only lunch/dinner: the no-cook seat is a sandwich, wrap or plate, not a yogurt-and-fruit bowl. */
      var ncands=MEAL_TEMPLATES.filter(function(t){ return t.slot===kind && t.nocook && !(noRx && slot==='pm' && t.id==='nc_bowl'); }).map(function(t, ti){
        var tp=tplPool(Pa, t.protein, sel.protein, star.protein), tc=tplPool(Ca, t.carb, sel.carb, star.carb), tf=tplPool(Fa, t.fat||[], sel.fat, star.fat);
        if(t.lead) tp=tp.filter(function(f){ return t.lead.indexOf(f.n)>=0; }).concat(tp.filter(function(f){ return t.lead.indexOf(f.n)<0; }));
        if(!tp.length || !tc.length) return null;
        if(t.needs && !t.needs.every(function(nd){ return tc.some(function(f){ return f.n===nd; }); })) return null;
        var mine=tp.concat(tc, tf).filter(function(f){ return tplMine.indexOf(f.n)>=0; }).length;
        return {t:(t.veg ? Object.assign({}, t, {vegs:rawV}) : t), tp:tp, tc:tc, tf:tf, score:-mine*10 + ((ti + k*3 + SEED) % 5)};
      }).filter(Boolean).sort(function(a,b){ return a.score-b.score; });
      runTemplates(ncands, [[0.95,0.12,1],[0.9,0.15,1],[0.85,0.15,1]], options.length+1);
      });
    }
    runTemplates(cands, [[0.95,0.12,1],[0.95,0.12,2]], n);
    /* Option 1 is pure Tier 1. If the tier-1 pool cannot yield three DIFFERENT meals, later
       options open to tier 2, then 3. That is not a compromise, it is the lesson: the leanest
       option first, then what it costs you to reach past it. */
    for(var tier=1; tier<=3 && options.length<n; tier++){
      for(var seed=0; seed<12 && options.length<n; seed++){
        var opt=buildOption(P,C,F,V,target,slot,seed,k+options.length,(abundanceTier(sel)||tier),star,chose);
        if(slot==='am' && (opt.parts||[]).some(function(x){ return /protein powder|yogurt|cottage/.test(x.n); })){
          /* A shake or yogurt breakfast does not get a handful of broccoli on the side. */
          var vegItems=(opt.parts||[]).filter(function(x){ return x.veg; }).map(function(x){ return x.grams+' g '+x.n+' (raw)'; });
          opt.parts=(opt.parts||[]).filter(function(x){ return !x.veg; });
          opt.items=opt.items.filter(function(x){ return vegItems.indexOf(x)<0; });
        }
        var key=opt.items.join('|');
        if(seen[key]) continue;
        seen[key]=1; opt.tier=tier; opt.name=plainMealName(opt); options.push(opt);
      }
    }
    /* If the food list genuinely cannot produce n DIFFERENT meals, return fewer rather than
       padding the deck with the same meal twice. A repeated option is not an option. */
    return {name:nm, target:target, options:options, thin:(options.length<n)};
  });

  /* Variety across the day (Jayme 2026-09-29): the FEATURED option per meal should not repeat the
     same protein family or the same carb as an earlier meal (the "turkey for breakfast AND lunch"
     complaint). We only REORDER each slot's options — every option in a slot hits the same numbers —
     preferring the lowest-tier non-repeating one; if a slot genuinely can't avoid it, keep its best. */
  (function(){
    var FAMSET={'ground beef':1,'steak':1,'chicken':1,'turkey':1,'white fish':1,'salmon':1,'tuna':1,'shrimp':1,'pork':1,'yogurt':1,'cottage cheese':1,'eggs':1,'protein powder':1,'tofu':1,'bison':1};
    var CARB_RX=/rice|potato|oats|bread|sourdough|bagel|pasta|quinoa|tortilla|granola|couscous|noodle|barley|farro|bean|lentil|chickpea|\bpeas\b|corn|english muffin|rice cake|cream of rice/i;
    function optFam(o){ var ps=(o&&o.parts)||[]; for(var i=0;i<ps.length;i++){ var f=proteinFamily(ps[i].n); if(FAMSET[f] && !/bacon|prosciutto/i.test(ps[i].n)) return f; } return null; }
    function optCarb(o){ var ps=(o&&o.parts)||[]; for(var i=0;i<ps.length;i++){ if(CARB_RX.test(ps[i].n)) return String(ps[i].n).toLowerCase().replace(/\s*\(.*/,'').trim(); } return null; }
    var userFams={}; (sel.protein||[]).forEach(function(n){ var f=proteinFamily(n); if(FAMSET[f]) userFams[f]=1; });
    var hasUser=Object.keys(userFams).length>0;
    var usedFam={}, usedCarb={};
    slots.forEach(function(sl){
      var opts=(sl.options||[]); if(!opts.length) return;
      /* Lowest penalty wins (ties keep the lower-tier/better option, since it's scanned first):
         repeat protein 1000 ≫ reach past her chosen proteins 100 ≫ repeat carb 10. */
      var best=0, bestPen=Infinity;
      for(var i=0;i<opts.length;i++){
        var fm=optFam(opts[i]), cb=optCarb(opts[i]), pen=0;
        if(fm && usedFam[fm]) pen+=1000;
        if(hasUser && fm && !userFams[fm]) pen+=100;
        if(cb && usedCarb[cb]) pen+=10;
        if(pen<bestPen){ bestPen=pen; best=i; if(pen===0) break; }
      }
      if(best>0){ opts.unshift(opts.splice(best,1)[0]); }
      var f0=opts[0], ff=optFam(f0), cc=optCarb(f0); if(ff)usedFam[ff]=1; if(cc)usedCarb[cc]=1;
    });
  })();

  if(S.shake) slots.push({name:'Protein shake', target:{protein:S.shake.protein},
    options:[{items:[S.shake.protein+'g protein shake'], parts:[{n:'protein shake', shake:true, grams:S.shake.protein}], cal:S.shake.calories,
              protein:S.shake.protein, carbs:0, fat:0}]});

  var nm=name?(String(name).split(' ')[0]+"'s"):'Your';
  var addedAll=[];
  Object.keys(addedFoods).forEach(function(k2){ addedAll=addedAll.concat(addedFoods[k2]); });
  return {title:nm+' nutrition system', days:PLAN_DAYS, glp1:GLP,
    frequency:S.frequency, label:S.label, optionsPerSlot:n,
    added:[...new Set(addedAll)],
    slots:slots, companions:generateCompanions(sel, COMPANIONS_PER_PLAN, name),
    note:'Seven days, built from '+n+' interchangeable options per meal. Every option in a slot '+
         'hits the same numbers, so you can swap any day for any other without doing the maths.'};
}

/* ═══════════════════════════════════════════════════════════════════════════
   CONDITION PROFILES — and the HYBRID case (LOCKED 2026-09-01)
   A member is not one label. She can be on a GLP-1 AND in menopause at the same
   time, and those two situations pull in OPPOSITE directions on volume. A PDF
   cookbook cannot resolve that; a rules engine can. This is the composition.
   ═══════════════════════════════════════════════════════════════════════════ */

/* Measured target: a condition deck runs at roughly DOUBLE the protein density of a
   general deck (about 10g protein per 100 kcal, against ~5.8 general). */
var CONDITION_PROTEIN_DENSITY = 10;   // grams protein per 100 kcal

function conditionProfile(flags){
  flags = flags || {};
  var glp1 = flags.glp1;                       // 'no' | 'on' | 'off' | 'considering'
  var meno = !!flags.menopause;
  var onGlp1 = (glp1 === 'on');
  var offGlp1 = (glp1 === 'off');
  var p = {
    key: 'general',
    proteinDensity: null,                      // null = use the normal phase maths
    optionsPerSlot: OPTIONS_PER_SLOT,          // 3 by default
    lowVolume: false, emphasiseCalcium: false, spreadFibre: false,
    headline: '', notes: []
  };

  if (onGlp1 && meno){
    /* THE HYBRID. Both raise the protein requirement, and they agree there. They DISAGREE on
       volume: menopause wants fibre spread across the day, a GLP-1 makes volume the binding
       constraint. Naming that conflict, and resolving it toward dense fibre rather than bulk,
       is the whole job. */
    p.key='glp1+menopause';
    p.proteinDensity=CONDITION_PROTEIN_DENSITY;
    p.optionsPerSlot=2; p.lowVolume=true; p.emphasiseCalcium=true; p.spreadFibre=true;
    p.headline='On a GLP-1 and in menopause';
    p.notes=[
      'Both of these raise your protein requirement, and on that they agree. Protein is the '+
      'highest priority in your plan and it does not move.',
      'They disagree about volume, and that is the part almost nobody handles. Menopause wants '+
      'fibre spread across the day. A GLP-1 makes volume the thing you cannot manage. So your '+
      'fibre comes from dense sources like chia, flax, berries and beans rather than from bulk '+
      'vegetables you will not finish.',
      'Calcium gets made visible rather than assumed, because bone is the quiet risk in this '+
      'season and a smaller appetite is how it gets missed.',
      'Fewer choices on purpose. Two options per meal, not three. A small appetite and decision '+
      'fatigue do not need a bigger menu.'
    ];
    return p;
  }
  if (onGlp1){
    p.key='glp1'; p.proteinDensity=CONDITION_PROTEIN_DENSITY;
    p.optionsPerSlot=2; p.lowVolume=true;
    p.headline='On a GLP-1';
    p.notes=[
      'Protein first and highest priority, in the smallest volume that carries it. The risk on a '+
      'GLP-1 is not overeating. It is under-eating protein and losing muscle alongside the fat.',
      'Fewer choices on purpose. Two options per meal, not three. Repetition is the feature here, '+
      'not a compromise.'
    ];
    return p;
  }
  if (offGlp1){
    p.key='glp1-offramp'; p.proteinDensity=CONDITION_PROTEIN_DENSITY;
    p.headline='Coming off a GLP-1';
    p.notes=[
      'The appetite comes back before the habits do. That gap is where the weight returns, and it '+
      'is the part you were almost certainly never taught.',
      'Your plan is built around a protein floor you can hold without the medication holding it '+
      'for you, and a structure for the weeks when the food noise comes back.'
    ];
    if (meno){ p.emphasiseCalcium=true; p.spreadFibre=true; p.key='glp1-offramp+menopause';
      p.headline='Coming off a GLP-1, in menopause';
      p.notes.push('Menopause is running underneath this, so the protein floor stays high and '+
        'calcium and fibre stay on the page rather than being assumed.'); }
    return p;
  }
  if (meno){
    p.key='menopause'; p.proteinDensity=CONDITION_PROTEIN_DENSITY;
    p.emphasiseCalcium=true; p.spreadFibre=true;
    p.headline='Perimenopause or menopause';
    p.notes=[
      'Protein floor goes up in this season, not down. That is the single biggest lever you have.',
      'Calcium-rich foods get made visible instead of assumed, and fibre gets spread across the '+
      'day rather than dumped into one meal.',
      'The scale gets read across weeks. It is going to be noisy week to week, and that noise is '+
      'not failure.'
    ];
    return p;
  }
  return p;
}

/* ===== RESTAURANT MEALS: complete orders from verified chain data =====
   Data lives in restaurant-data.js (RESTAURANT_DB), built from the official chain nutrition
   files in data/restaurants/. Every item carries its source.
   Rules (Jayme, Sept 2026): a meal is a REAL order. It always has a main (or a full bowl built
   the way the line builds it). Protein goes up only with a real add-on the chain sells. Sides are
   lean sides. Sauces and dressings are never added silently. No "half meals". */
var RESTAURANT_RULES=[
  "Protein you can see. Build around it.",
  "Grilled, not fried. Ask for light oil.",
  "Sauce and dressing on the side.",
  "One starch. Skip the bread, chips or fries if the meal already has one.",
  "Zero-calorie drink."
];
var RM_ROW={name:0,serving:1,cat:2,kcal:3,p:4,c:5,f:6,lto:7,src:8};
/* Eating style at restaurants (Jayme 2026-09-28). A client who said "no red meat" should not be handed
   an Arby's roast beef. Filter the chain's items by the same style she picked for her food lists. */
var RM_STYLE_BLOCK={
  'no red meat': /\b(beef|steak|ribeye|sirloin|burger|brisket|prime rib|pastrami|corned|lamb|bison|veal|meatball|philly|patty|big mac|whopper|quarter pounder)\b/i,
  'no pork':     /\b(pork|bacon|ham|sausage|pepperoni|prosciutto|carnitas|chorizo|bratwurst)\b/i,
  'pescatarian': /\b(beef|steak|ribeye|sirloin|burger|brisket|lamb|bison|pork|bacon|ham|sausage|chicken|turkey|patty|nugget|wing|philly|carnitas|barbacoa|asada|meatball)\b/i,
  'vegetarian':  /\b(beef|steak|burger|lamb|bison|pork|bacon|ham|sausage|chicken|turkey|fish|salmon|tuna|shrimp|cod|tilapia|nugget|wing|patty|meat|anchov)\b/i
};
RM_STYLE_BLOCK['vegan']=RM_STYLE_BLOCK['vegetarian'];
/* ALLERGENS AT RESTAURANTS (Tim Downey build, 2026-10-07). The meal engine filters allergens through
   FOOD_DB's `a:[...]` tags, but the eating-out section only ever saw `style`, so a gluten-free client
   was being handed a pita. Restaurant rows are free text, so this matches the dish wording instead. */
var RM_ALLERGEN_BLOCK={
  gluten:    /\b(breads?|buns?|brioche|rolls?|wraps?|flour tortillas?|tortillas?|pitas?|naan|bagels?|biscuits?|croissants?|toast|pastas?|noodles?|spaghetti|penne|macaroni|couscous|barley|orzo|breaded|battered|panko|crispy|crackers?|croutons?|pretzels?|flatbreads?|pizza|calzone|subs?|hoagies?|quesadillas?|burritos?(?!\s*bowl)|cakes?|cookies?|brownies?|muffins?|pancakes?|waffles?|churros?|teriyaki|soy sauce|beer)\b/i,
  dairy:     /\b(cheese|cheddar|mozzarella|parmesan|provolone|feta|queso|\bmilk\b|cream|creamy|butter(?!\s*lettuce)|yogurt|ranch|alfredo|latte|frappuccino|ice cream|custard|tzatziki)\b/i,
  nut:       /\b(peanut|almond|cashew|walnut|pecan|pistachio|hazelnut|macadamia|nuts?\b|pesto|satay)\b/i,
  egg:       /\b(eggs?\b|omelet|mayo|mayonnaise|aioli|hollandaise|meringue|custard)\b/i,
  soy:       /\b(soy|tofu|edamame|teriyaki|miso|tempeh)\b/i,
  shellfish: /\b(shrimp|prawn|crab|lobster|scallop|clam|mussel|oyster|crawfish|calamari)\b/i,
  fish:      /\b(fish|salmon|tuna|cod|tilapia|anchov|halibut|haddock|pollock|filet[\s-]*o)\b/i,
  coconut:   /\b(coconuts?|coco ?nut)\b/i,
  sesame:    /\b(sesame|tahini|hummus|za'?atar)\b/i,
  corn:      /\b(corn|cornmeal|polenta|grits|hominy|masa|tortilla chips?|corn tortillas?|popcorn|elote)\b/i,
  mustard:   /\b(mustard|dijon|honey mustard)\b/i,
  celery:    /\b(celery|celeriac)\b/i,
  allium:    /\b(onions?|shallots?|scallions?|garlic|leeks?|chives?|green onions?)\b/i,
  nightshade:/\b(tomato(es)?|potato(es)?|eggplants?|bell peppers?|peppers?|paprika|cayenne|chil(i|e|li)(es|s)?|jalape|poblano|chipotle|salsa|marinara|ketchup)\b/i,
  mollusk:   /\b(clams?|mussels?|oysters?|scallops?|squid|calamari|octopus)\b/i
};
RM_ALLERGEN_BLOCK['wheat']=RM_ALLERGEN_BLOCK.gluten;
RM_ALLERGEN_BLOCK['tree nut']=RM_ALLERGEN_BLOCK.nut;
RM_ALLERGEN_BLOCK['peanut']=RM_ALLERGEN_BLOCK.nut;
/* A style can also be stated as an allergen ("gluten free" in the style box), so both are read. */
function rmStyleOk(style, allergies){
  var rxs=styleList(style).map(function(st){ return RM_STYLE_BLOCK[st]; }).filter(Boolean);
  styleList(style).forEach(function(st){
    var key=st.replace(/\s*(free|intolerant|allergy)\s*$/,'').trim();
    if(RM_ALLERGEN_BLOCK[key]) rxs.push(RM_ALLERGEN_BLOCK[key]);
  });
  (Array.isArray(allergies)?allergies:String(allergies||'').split(/[,|;]/)).forEach(function(a){
    var key=String(a||'').toLowerCase().replace(/\s*(free|intolerant|allergy)\s*$/,'').trim();
    if(RM_ALLERGEN_BLOCK[key]) rxs.push(RM_ALLERGEN_BLOCK[key]);
  });
  if(!rxs.length) return null;
  return function(i){ var s=i.name+' '+i.serving; return !rxs.some(function(rx){ return rx.test(s); }); };
}
function rmItems(chain){
  var d=(typeof RESTAURANT_DB!=='undefined')&&RESTAURANT_DB.chains[chain]; if(!d) return [];
  return d.items.map(function(r){ return {name:r[0],serving:r[1],cat:r[2],kcal:r[3],p:r[4],c:r[5],f:r[6],lto:!!r[7],src:d.src[r[8]]||''}; });
}
function rmKids(i){ return /\bkid|cub meal|junior|jr\.?\b|mini\b/i.test(i.name+' '+i.serving); }
function rmLabel(i, role){
  var n=i.name.replace(/\s*\([^)]*\b(add-?on|add extra|protein component|component|pasta topping|protein option)\b[^)]*\)/ig,' ').replace(/\s+/g,' ').trim();
  n=n.replace(/,\s*(ingredient|cup and|medium|small|large|regular|bowl portion)\b.*$/i,'').replace(/\s*\(supplier [a-z]\)/ig,'');
  if(role==='add-on' && i.cat==='component_protein') n='Extra '+n.toLowerCase();
  return n;
}
function rmTotals(list){
  var t={kcal:0,p:0,c:0,f:0}; list.forEach(function(i){ t.kcal+=i.kcal; t.p+=i.p; t.c+=i.c; t.f+=i.f; });
  t.kcal=Math.round(t.kcal); t.p=Math.round(t.p); t.c=Math.round(t.c); t.f=Math.round(t.f); return t;
}
/* Lower is better. Overshoot costs more than undershoot, protein short costs most. */
function rmScore(c, calT, proT){
  var t=c.t, e=(t.kcal-calT)/calT, pr=t.p/proT;
  var s=Math.max(0,Math.abs(e)-0.05)*(e>0?3:1.5);          // inside +-5% of calories is a perfect fit
  s+=Math.max(0,0.95-pr)*3 + Math.max(0,pr-1.35)*0.5;       // protein 95-135% is a perfect fit
  var extras=c.kind!=='main' ? c.protein.length-1 : c.parts.length-1;
  s+=extras*0.05;                                           // simpler orders win ties
  c.parts.forEach(function(p){ if(rmKids(p)) s+=0.08; });   // kids portions only when they really help
  return s;
}
function rmBowls(items){
  var comp=items.filter(function(i){ return /^component_/.test(i.cat) && !i.lto && !rmKids(i); });
  var greens=comp.filter(function(i){ return i.cat==='component_base' && /green|lettuce|romaine|arugula|spinach|salad/i.test(i.name); });
  var grains=comp.filter(function(i){ return i.cat==='component_base' && /rice|grain|quinoa|farro|lentil/i.test(i.name); });
  var beans=comp.filter(function(i){ return /\bbeans?\b/i.test(i.name) && i.kcal<=160; });
  var prots=comp.filter(function(i){ return i.cat==='component_protein' && i.p>=12; });
  var buns=comp.filter(function(i){ return i.cat==='component_base' && /\bbun\b|\broll\b|bread/i.test(i.name) && !/mini|kid|hot dog/i.test(i.name); });
  if(!greens.length && !grains.length && buns.length && prots.length){
    /* Parts-only burger chains (Five Guys): bun or lettuce wrap, one or two patties, the free veg. */
    var free0=comp.filter(function(i){ return i.cat==='component_topping' && i.kcal<=15; }).slice(0,4);
    var cheese=comp.filter(function(i){ return i.cat==='component_topping' && /cheese/i.test(i.name) && i.kcal<=80; }).slice(0,1);
    var outB=[];
    prots.filter(function(p){ return /patty|burger|chicken|steak/i.test(p.name); }).forEach(function(p1){
      [[p1],[p1,p1]].forEach(function(pp){ [null].concat(buns.slice(0,1)).forEach(function(bun){ [null].concat(cheese).forEach(function(ch){
        outB.push({kind:'build', parts:[bun].concat(pp, free0, [ch]).filter(Boolean), protein:pp, bunless:!bun});
      }); }); });
    });
    return outB;
  }
  var free=comp.filter(function(i){ return i.cat==='component_topping' && i.kcal<=40 && !/lettuce|romaine/i.test(i.name); });
  var veg=free.filter(function(i){ return /fajita|vegetable|veggie|tomato|cucumber|onion|pepper|pico/i.test(i.name) && !/salsa/i.test(i.name); }).slice(0,1)
    .concat(free.filter(function(i){ return /salsa|pico/i.test(i.name); }).sort(function(a,b){return a.kcal-b.kcal;}).slice(0,1));
  var rich=comp.filter(function(i){ return i.cat==='component_topping' && i.kcal>40 && i.kcal<=250; });
  if(!prots.length || (greens.length+grains.length)<1) return [];
  var out=[], G=[null].concat(greens.slice(0,1)), R=[null].concat(grains), B=[null].concat(beans), X=[null].concat(rich);
  /* Two proteins are ordered one of two ways, and the order has to say which:
     HALF AND HALF (a half portion of each, same as one serving) or DOUBLE MEAT (a full portion of each). */
  var half=function(i){ return {name:i.name, serving:i.serving, cat:i.cat, kcal:i.kcal/2, p:i.p/2, c:i.c/2, f:i.f/2, lto:i.lto, src:i.src, half:true}; };
  prots.forEach(function(p1, i1){
    var pairs=[[p1]];
    prots.forEach(function(p2, i2){
      if(p2===p1) pairs.push([p1,p1]);                              // double portion of one meat
      else if(i2>i1){ pairs.push([p1,p2]); pairs.push([half(p1),half(p2)]); }
    });
    pairs.forEach(function(pp){
      G.forEach(function(g){ R.forEach(function(r){ if(!g&&!r) return;
        B.forEach(function(b){ X.forEach(function(x){
          var parts=[g,r,b].concat(pp, veg, [x]).filter(Boolean);
          out.push({kind:'bowl', parts:parts, protein:pp});
        }); });
      }); });
    });
  });
  return out;
}
function rmCombos(items, slot){
  var ok=items.filter(function(i){ return !i.lto && i.kcal>0; });
  var breakfastOnly=ok.filter(function(i){return i.cat==='main';}).length<3;
  var anchors=ok.filter(function(i){
    if(slot==='breakfast') return i.cat==='breakfast' || (breakfastOnly&&i.cat==='main');
    return i.cat==='main' || (breakfastOnly&&i.cat==='breakfast');
  }).filter(function(i){ return i.p>=8; });
  var addons=ok.filter(function(i){
    return ((i.cat==='protein_addon' || i.cat==='component_protein' || (i.cat==='drink'&&i.p>=15)) && i.p>=8 && i.p*4/i.kcal>=0.3)
      || (i.cat==='main' && i.p>=15 && i.p*4/i.kcal>=0.6);     // very lean mains double as add-ons (8 ct grilled nuggets)
  });
  var sides=ok.filter(function(i){ return i.cat==='side' && i.kcal<=220; });
  addons=addons.filter(function(i){ return !/collagen/i.test(i.name); });     // collagen is not a complete protein
  if(slot==='breakfast'){                                                     // breakfast has to read as breakfast
    addons=addons.filter(function(i){ return !/patty|burger|chili|roast beef|steak tips|tender|strip|diced chicken|snacker|thigh|drumstick|wing|nugget(?!.*grill)/i.test(i.name) || /grilled nugget|grilled filet/i.test(i.name); });
    sides=sides.filter(function(i){ return /fruit|apple|berr|banana|yogurt|parfait|oat|egg|hash|grits|melon|grape|orange|mandarin/i.test(i.name); });
  }
  /* An add-on has to make sense on the thing it is added to: extra patty on a burger, extra
     chicken on a chicken dish, salad or bowl. A whole lean entree (8 ct grilled nuggets) goes with anything. */
  var BEEF_MAIN=/burger|whopper|stack|smasher|hamburger|dave'?s|baconator|double-double|patty melt|cheeseburger/i;
  var fits=function(a, x){
    if(x.cat==='main' || x.cat==='drink' || /latte|matcha|shake|milk\b|protein powder|jerky|egg/i.test(x.name)) return true;
    if(/patty|burger|ground beef/i.test(x.name)) return BEEF_MAIN.test(a.name);
    if(BEEF_MAIN.test(a.name)) return /bacon|egg|cheese/i.test(x.name);
    return true;
  };
  var combos=[];
  anchors.forEach(function(a){
    var A=[[]], addons0=addons;
    addons=addons0.filter(function(x){ return fits(a,x); });
    var drink=function(i){ return i.cat==='drink' || /latte|matcha|shake|smoothie|protein powder|milk\b/i.test(i.name); };
    addons.forEach(function(x,ix){ A.push([x]); if(!drink(x)) A.push([x,x]);
      addons.slice(ix+1).forEach(function(y){ if(!(drink(x)&&drink(y))) A.push([x,y]); }); });
    A.forEach(function(ad){
      [null].concat(sides).forEach(function(s){
        combos.push({kind:'main', anchor:a, parts:[a].concat(ad, s?[s]:[]), protein:ad});
      });
    });
    addons=addons0;
  });
  if(slot!=='breakfast') rmBowls(items).forEach(function(b){ combos.push(b); });
  return combos;
}
/* chain: a RESTAURANT_DB key. target: {calories, protein} for ONE meal.
   Returns {chain, target, options:[{title, items:[...], totals, fit}], rules, sources, empty}. */
function restaurantMeals(chain, target, opts){
  opts=opts||{};
  var calT=Math.max(200,+target.calories||0), proT=Math.max(10,+target.protein||0);
  var items=rmItems(chain), slot=opts.slot||'meal', want=opts.count||3;
  var styleOk=rmStyleOk(opts.style, opts.allergies), disRx=dislikeRx(opts.dislikes);
  var ok=function(i){ return (!styleOk || styleOk(i)) && dislikesOk(disRx, i.name+' '+i.serving); };
  var kept=items.filter(ok); if(kept.length) items=kept;
  var combos=rmCombos(items, slot);
  combos.forEach(function(c){ c.t=rmTotals(c.parts); c.s=rmScore(c, calT, proT); });
  var fits=combos.filter(function(c){ return c.t.kcal<=calT*1.10 && c.t.p>=proT*0.90; });
  var pool=(fits.length? fits : combos).sort(function(a,b){ return a.s-b.s; });
  /* Variety (Jayme 2026-09-29): the 3 eating-out options should be genuinely different — no repeated
     ENTRÉE protein (chicken sandwich + chicken bowl is still "chicken") and no repeated SIDE. Strict
     pass enforces both; a relaxed second pass fills any remaining seats so we still return 3. */
  function rmProtKey(nm){ nm=String(nm||'').toLowerCase();
    if(/chicken|nugget|tender(?!loin)|\bwing/.test(nm)) return 'chicken';
    if(/turkey/.test(nm)) return 'turkey';
    if(/salmon/.test(nm)) return 'salmon';
    if(/shrimp|prawn/.test(nm)) return 'shrimp';
    if(/\bfish\b|cod|tilapia|tuna|haddock|pollock|filet[\s-]*o/.test(nm)) return 'fish';
    if(/steak|sirloin|ribeye|brisket|burger|cheeseburger|patty|angus|roast beef|prime rib|\bbeef\b|meatball/.test(nm)) return 'beef';
    if(/carnitas|barbacoa|pulled pork|\bpork\b|bacon|\bham\b|sausage/.test(nm)) return 'pork';
    if(/\begg\b/.test(nm)) return 'egg';
    if(/tofu|veggie|black bean|\bbean\b|lentil|falafel|impossible|beyond/.test(nm)) return 'veg';
    return nm; }
  function rmEntree(c){ if(c.kind==='main' && c.anchor) return rmProtKey(c.anchor.name); var p=(c.protein&&c.protein[0]); return p?rmProtKey(p.name):(c.anchor?rmProtKey(c.anchor.name):''); }
  function rmSides(c){ return (c.parts||[]).filter(function(p){ return p.cat==='side'; }).map(function(p){ return String(p.name).toLowerCase(); }); }
  var picked=[], seenKey={}, usedEntree={}, usedSide={};
  function rmKey(c){ return c.kind!=='main' ? c.kind+':'+c.protein.map(function(p){return p.name;}).sort()[0]+(c.bunless?':wrap':'') : c.anchor.name; }
  function rmPass(strict){
    for(var i=0;i<pool.length && picked.length<want;i++){
      var c=pool[i], key=rmKey(c);
      if(seenKey[key]) continue;
      if(strict){
        var es=rmEntree(c); if(es && usedEntree[es]) continue;
        if(rmSides(c).some(function(s){ return usedSide[s]; })) continue;
      }
      seenKey[key]=1; picked.push(c);
      var e2=rmEntree(c); if(e2) usedEntree[e2]=1;
      rmSides(c).forEach(function(s){ usedSide[s]=1; });
    }
  }
  rmPass(true); rmPass(false);
  var options=picked.map(function(c){
    var counts={}, rows=[];
    c.parts.forEach(function(p){ var k=p.name+'|'+p.serving+(p.half?'|half':''); if(counts[k]){ counts[k].qty++; return; } counts[k]={item:p, qty:1}; rows.push(counts[k]); });
    var lines=rows.map(function(r){
      var role = c.kind!=='main' ? (r.item.cat==='component_protein'?'protein':'bowl')
               : r.item===c.anchor ? 'main' : (r.item.cat==='side'?'side':'add-on');
      var nm=rmLabel(r.item, role), qty=r.qty;
      var twoMeats=c.kind==='bowl' && c.protein.length>1;
      if(role==='protein' && c.kind==='bowl'){
        if(r.item.half) nm+=' (half portion)';
        else if(r.qty>1){ nm+=' (double portion)'; qty=1; }
        else nm+=twoMeats ? ' (full portion)' : ' (one portion)';
      }
      return {name:nm, serving:r.item.serving, qty:qty, portions:r.qty, role:role,
              kcal:Math.round(r.item.kcal*r.qty), p:Math.round(r.item.p*r.qty), src:r.item.src};
    });
    var title = c.kind!=='main'
      ? (c.kind==='bowl' ? 'Bowl: ' : c.bunless ? 'Lettuce wrap or bowl: ' : 'Build it: ')+lines.map(function(l){ return (l.qty>1?'double ':'')+l.name; }).join(', ')
        +(c.kind==='bowl' && c.protein.length>1 ? (c.protein[0].half ? '. Ask for half and half.' : c.protein[0]===c.protein[1] ? '. Ask for double meat.' : '. Ask for double meat, a full portion of each.') : '')
      : lines.map(function(l){ return (l.qty>1?l.qty+'x ':'')+l.name; }).join(' + ');
    return {title:title, items:lines, totals:c.t,
            fit:{kcalPct:Math.round(c.t.kcal/calT*100), proteinPct:Math.round(c.t.p/proT*100)}};
  });
  var d=(typeof RESTAURANT_DB!=='undefined')&&RESTAURANT_DB.chains[chain];
  return {chain:chain, target:{calories:calT, protein:proT}, options:options, rules:RESTAURANT_RULES,
          retrieved:d?d.retrieved:'', official:d?d.official!==0:false, empty:!options.length};
}
function restaurantChains(){ return (typeof RESTAURANT_DB!=='undefined')? Object.keys(RESTAURANT_DB.chains).sort() : []; }

/* ===== HIGH-PROTEIN BUILDS (our own algorithm; MenuFit-style, done from our own data) =====
   restaurantMeals() fits a client's per-meal TARGET. restaurantBuilds() instead surfaces an
   ASSORTMENT of realistic, high-protein single-dish builds per chain, ranked by protein within
   calorie bands — the "browse any restaurant" mode. Same verified data (RESTAURANT_DB) and the
   same combo engine (rmCombos); the selection, banding, density scoring and naming are ours, so
   the output is our design even where the combination lands on the same food as someone else.
   Returns { chain, builds:[{name, band, bandLabel, order, items:[...], totals:{kcal,p,c,f},
   density}], official, retrieved, empty }. density = g protein per 100 kcal. */
var RB_BANDS=[
  {key:'light',    label:'Lighter',  min:0,   max:450},
  {key:'standard', label:'Standard', min:450, max:600},
  {key:'big',      label:'Big',      min:600, max:820}
];
function rbProtKey(nm){ nm=String(nm||'').toLowerCase();
  if(/shrimp|prawn/.test(nm)) return 'shrimp';
  if(/salmon/.test(nm)) return 'salmon';
  if(/\bfish\b|cod|tilapia|tuna|haddock|pollock|filet[\s-]*o/.test(nm)) return 'fish';
  // BEEF "filet" only in an unmistakably-beef context (steakhouse cuts) — checked before chicken so
  // that a bare "filet" (which at chicken chains like Chick-fil-A means a chicken filet) falls to chicken.
  if(/filet\s*mignon|dallas filet|steakhouse filet|filet\s*(?:&|and)\s*lobster|filet\s*medallion|\d+\s*oz\s*filet/.test(nm)) return 'beef';
  if(/chick|nugget|tender(?!loin)|\bwing|\bfilet\b|chik|chik'?n/.test(nm)) return 'chicken';   // chick = chicken / Chick-fil-A / chick-n-strips; bare "filet" = chicken filet (CFA, Culver's, etc.)
  if(/turkey/.test(nm)) return 'turkey';
  if(/steak|sirloin|ribeye|brisket|burger|cheeseburger|patty|angus|roast beef|prime rib|\bbeef\b|meatball|philly|flat iron|\bstrip\b|porterhouse|t-bone|double.?double|smash|slider/.test(nm)) return 'beef';
  if(/carnitas|barbacoa|pulled pork|\bpork\b|bacon|\bham\b|sausage|chorizo|al pastor/.test(nm)) return 'pork';
  if(/\begg\b/.test(nm)) return 'egg';
  if(/tofu|veggie|black bean|\bbean\b|lentil|falafel|impossible|beyond/.test(nm)) return 'veg';
  return nm.split(/[\s,]/)[0]; }
/* which parts carry the protein (to cap a build at a realistic 1-2 protein sources) */
function rbProteins(c){
  if(c.kind!=='main') return (c.parts||[]).filter(function(p){ return p.cat==='component_protein'; });
  return [c.anchor].concat(c.protein||[]).filter(Boolean);
}
var RB_SEAFOOD={shrimp:1,salmon:1,fish:1};
/* Build an ORIGINAL, descriptive name from the real components. Descriptor encodes the build's
   character (lean / power / double / surf-and-turf); the protein + format are factual. */
function rbName(c){
  /* name proteins = the FOOD proteins (a protein drink adds grams but shouldn't name the dish) */
  var prots=rbProteins(c).filter(function(p){ return p.cat!=='drink' && !/latte|matcha|shake|smoothie|coffee|protein drink|milk\b/i.test(p.name); });
  if(!prots.length) prots=rbProteins(c);
  var keys=prots.map(function(p){ return rbProtKey(p.name); });
  var uniq=[]; keys.forEach(function(k){ if(uniq.indexOf(k)<0) uniq.push(k); });
  var NICE={chicken:'Chicken',turkey:'Turkey',pork:'Pork',shrimp:'Shrimp',salmon:'Salmon',fish:'Fish',egg:'Egg',veg:'Veggie'};
  function nameWithKey(k){ for(var i=0;i<prots.length;i++){ if(rbProtKey(prots[i].name)===k) return prots[i].name; } return ''; }
  var JUNK={add:1,hard:1,the:1,and:1,side:1,extra:1,with:1,order:1,hot:1,plain:1,regular:1,small:1,large:1,kids:1};
  function wordFor(k){                                   // beef is named by the actual cut: a patty is a Burger, not a Steak
    if(k==='beef'){ var nm=nameWithKey(k);
      if(/burger|patty|cheeseburger|double.?double|smash|slider|hamburger/i.test(nm)) return 'Burger';
      if(/steak|sirloin|ribeye|filet|brisket|prime rib|t-?bone|porterhouse|flat iron|\bstrip\b|angus/i.test(nm)) return 'Steak';
      return 'Beef'; }
    if(NICE[k]) return NICE[k];
    if(!k || k.length<3 || JUNK[k]) return null;         // true junk (add-ons, stopwords) → left out of the name
    return cap(k);                                       // real but uncommon protein (lobster, crab, etc.)
  }
  var words=[]; uniq.forEach(function(k){ var w=wordFor(k); if(w && words.indexOf(w)<0) words.push(w); });
  if(!words.length) words=['Protein'];
  var surf = uniq.length===2 && (RB_SEAFOOD[uniq[0]]||RB_SEAFOOD[uniq[1]]) && (uniq.indexOf('beef')>=0 || uniq.indexOf('chicken')>=0 || uniq.indexOf('pork')>=0);
  var proWord = words.length>=2 ? words[0]+' & '+words[1] : words[0];
  var fmt = c.kind==='bowl' ? 'Bowl' : (c.bunless ? 'Stack' : (/nugget|tender|wing|bites|strip|finger/i.test((prots[0]||{}).name||'') ? 'Box' : 'Plate'));
  /* Descriptor comes from the calorie band (Lean / Power / Loaded) so builds of the same protein read
     distinctly instead of a wall of identical "Double ___" names. */
  var desc;
  if(surf) desc='Surf & Turf';
  else if(c.t.kcal<=450) desc='Lean';
  else if(c.t.kcal>=600) desc='Loaded';
  else desc='Power';
  return (desc+' '+proWord+' '+fmt).replace(/\bKid'?s\s+/i,'').replace(/\s+/g,' ').trim();
}
function cap(s){ s=String(s||''); return s.charAt(0).toUpperCase()+s.slice(1); }
/* A human "how to order" line from the parts: anchor, then adds, then the side. */
function rbOrder(c){
  var counts={}, order=[];
  c.parts.forEach(function(p){ var nm=rmLabel(p, p===c.anchor?'main':(p.cat==='side'?'side':'add-on'));
    if(counts[nm]) counts[nm].q++; else { counts[nm]={q:1,p:p}; order.push(nm); } });
  var mains=[], adds=[], sides=[];
  order.forEach(function(nm){ var r=counts[nm], lbl=(r.q>1?r.q+'x ':'')+nm;
    if(c.kind==='main'){ if(r.p===c.anchor) mains.push(lbl); else if(r.p.cat==='side') sides.push(lbl); else adds.push(lbl); }
    else { if(r.p.cat==='component_protein') adds.push(lbl); else if(/base|green|rice|grain/.test(r.p.cat)||/bowl|salad/i.test(r.p.name)) mains.push(lbl); else sides.push(lbl); } });
  var s='';
  if(c.kind==='bowl'){ s='Build a bowl: '+mains.concat(adds).join(', '); if(c.protein&&c.protein.length>1) s+=c.protein[0].half?'. Ask for half and half.':(c.protein[0]===c.protein[1]?'. Ask for double meat.':'. Full portion of each protein.'); }
  else if(c.bunless){ s='Order '+adds.concat(mains).join(' + ')+' as a lettuce wrap or bowl'; }
  else { s='Order the '+mains.join(' + '); if(adds.length) s+=', add '+adds.join(' + '); }
  if(sides.length && c.kind!=='bowl') s+=' with '+sides.join(', ')+' on the side';
  return s.replace(/\s+/g,' ').trim();
}
function restaurantBuilds(chain, opts){
  opts=opts||{};
  var items=rmItems(chain), slot=opts.slot||'meal';
  var styleOk=rmStyleOk(opts.style, opts.allergies), disRx=(typeof dislikeRx==='function')?dislikeRx(opts.dislikes):null;
  var ok=function(i){ return (!styleOk||styleOk(i)) && (typeof dislikesOk!=='function'||dislikesOk(disRx, i.name+' '+i.serving)); };
  var kept=items.filter(ok); if(kept.length) items=kept;
  var combos=rmCombos(items, slot);
  combos.forEach(function(c){ c.t=rmTotals(c.parts); c.pros=rbProteins(c); c.dens=c.t.kcal>0?c.t.p/c.t.kcal*100:0; });
  function realistic(min,maxP,maxParts,densMin){
    return combos.filter(function(c){
      return c.t.kcal>=200 && c.t.kcal<=820 && c.pros.length>=1 && c.pros.length<=maxP
        && c.parts.length<=maxParts && c.t.p>=min && c.t.p<=110 && c.dens>=densMin;
    });
  }
  var pool=realistic(28,2,5,9);
  if(pool.length<6) pool=realistic(20,2,6,7);
  if(pool.length<4) pool=realistic(12,3,7,5);
  pool.sort(function(a,b){ return b.t.p-a.t.p; });
  /* pick a spread across calorie bands; dedupe by protein identity + rounded size for variety */
  var builds=[], seen={}, perBand={light:0,standard:0,big:0};
  var PER_BAND=opts.perBand||3, MAX=opts.max||9;
  function bandOf(k){ for(var i=0;i<RB_BANDS.length;i++){ if(k<=RB_BANDS[i].max) return RB_BANDS[i]; } return RB_BANDS[RB_BANDS.length-1]; }
  function entreeKey(c){ var u=[]; c.pros.map(function(p){ return rbProtKey(p.name); }).forEach(function(k){ if(u.indexOf(k)<0) u.push(k); }); return u.sort().join('+'); }  // unique protein TYPES (single vs doubled of the same protein collapse to one per band)
  for(var pass=0; pass<2 && builds.length<MAX; pass++){
    for(var i=0;i<pool.length && builds.length<MAX;i++){
      var c=pool[i], b=bandOf(c.t.kcal);
      var ek=entreeKey(c), dedup=ek+'|'+b.key;   // one build per protein-combo per calorie band (no near-identical repeats)
      if(seen[dedup]) continue;
      if(pass===0 && perBand[b.key]>=PER_BAND) continue;      // first pass: spread across bands
      if(pass===0 && builds.some(function(x){ return x._ek===ek; }) && builds.filter(function(x){return x._ek===ek;}).length>=1) continue; // limit repeats of same protein on pass 1
      seen[dedup]=1; perBand[b.key]++;
      builds.push({ _ek:ek, _c:c, name:rbName(c), band:b.key, bandLabel:b.label, order:rbOrder(c),
        items:c.parts.map(function(p){ return {name:rmLabel(p, p===c.anchor?'main':(p.cat==='side'?'side':'add-on')), serving:p.serving, kcal:Math.round(p.kcal), p:Math.round(p.p), src:p.src}; }),
        totals:{kcal:c.t.kcal, p:c.t.p, c:c.t.c, f:c.t.f}, density:+(c.dens.toFixed(1)) });
    }
  }
  /* Collapse any builds that ended up with the same display name to one — keep the highest-protein version —
     so the list reads as distinct named builds, never near-duplicates or grams-suffixed repeats. */
  (function(){ var byName={}; builds.forEach(function(b){ var ex=byName[b.name]; if(!ex || b.totals.p>ex.totals.p) byName[b.name]=b; });
    builds=Object.keys(byName).map(function(n){ return byName[n]; }); })();
  builds.sort(function(a,b){ return a.totals.kcal-b.totals.kcal; });
  builds.forEach(function(x){ delete x._ek; delete x._c; });
  var d=(typeof RESTAURANT_DB!=='undefined')&&RESTAURANT_DB.chains[chain];
  return { chain:chain, builds:builds, rules:RESTAURANT_RULES,
    retrieved:d?d.retrieved:'', official:d?d.official!==0:false, empty:!builds.length };
}

/* ===== SWAP SYSTEM =====
   Trade any food for another and land on the same numbers. A swap matches the food's ANCHOR macro:
   protein for protein, carbs for carbs, fat for fat. That keeps the meal doing the same job. The
   side effects (a swap that brings extra carbs or fat along) are called out so the member can trim
   elsewhere, never hidden. Portions use the same rounding the deck prints, so a swap reads like a
   real serving. */
var SWAP_ANCHOR={protein:'p', carb:'c', fat:'f'};
var SWAP_MACRO_NAME={p:'protein', c:'carbs', f:'fat'};
function swapFind(name){
  var cats=['protein','carb','fat','fruit'];
  for(var i=0;i<cats.length;i++){
    var list=FOOD_DB[cats[i]]||[];
    for(var j=0;j<list.length;j++){ if(list[j].n===name) return {cat:(cats[i]==='fruit'?'carb':cats[i]), food:list[j]}; }
  }
  return null;
}
/* All foods a member can swap between, grouped, respecting eating style and allergies. */
function swapFoods(opts){
  opts=opts||{};
  return {protein:safeFoods('protein',opts.style,opts.allergies),
          carb:safeFoods('carb',opts.style,opts.allergies),
          fat:safeFoods('fat',opts.style,opts.allergies)};
}
function swapNote(base, bu, m, key){
  var notes=[], bc=bu*(base.c||0), bf=bu*(base.f||0), bp=bu*(base.p||0);
  if(key!=='c' && m.c-bc>=8)  notes.push('brings about '+Math.round(m.c-bc)+'g more carbs, so go a little lighter on your carb');
  if(key!=='f' && m.f-bf>=5)  notes.push('brings about '+Math.round(m.f-bf)+'g more fat, so skip or halve the added fat');
  if(key!=='p' && m.p-bp>=8)  notes.push('adds about '+Math.round(m.p-bp)+'g protein, a bonus');
  if(key==='p' && bp-m.p>=6)  notes.push('lands a little under on protein');
  return notes.join('; ');
}
/* name: a FOOD_DB food name. units: how much of it (in that food's unit, e.g. 6 for 6 oz).
   Returns {category, macro, from:{...}, swaps:[{name, qty, kcal, p, c, f, delta, tier, note, src}]} */
function foodSwaps(name, units, opts){
  opts=opts||{};
  var hit=swapFind(name); if(!hit) return null;
  var base=hit.food, key=SWAP_ANCHOR[hit.cat];
  var bu=displayUnits(base, +units||1), grams=bu*base[key], baseKcal=bu*(base.kcal||0);
  var pool=safeFoods(hit.cat, opts.style, opts.allergies).filter(function(f){ return f.n!==base.n && (f[key]||0)>0; });
  var swaps=pool.map(function(f){
    var raw=grams/f[key];
    if(raw>(f.max||99)*1.25) return null;                        // a portion nobody would eat
    var m=macrosOf(f, raw);
    if(m[key] < grams*0.8) return null;                          // rounding lost too much
    return {name:f.n, qty:fmtQty(f,null,raw), tier:f.t,
            kcal:Math.round(m.kcal), p:Math.round(m.p), c:Math.round(m.c), f:Math.round(m.f),
            delta:Math.round(m.kcal-baseKcal), note:swapNote(base, bu, m, key), src:f.src};
  }).filter(Boolean).sort(function(a,b){ return (a.tier-b.tier) || (Math.abs(a.delta)-Math.abs(b.delta)); });
  return {category:hit.cat, macro:SWAP_MACRO_NAME[key],
          from:{name:base.n, qty:fmtQty(base,null,bu), grams:Math.round(grams), kcal:Math.round(baseKcal)},
          swaps:swaps};
}
/* The member's swap chart: for ONE meal, every protein that gives her the meal's protein, every carb
   that gives her the meal's carbs, and a standard 10g serving of added fat. perMeal = mealSplit().perMeal */
var SWAP_FAT_SERVING=10;
function swapChart(perMeal, opts){
  opts=opts||{};
  function col(cat, grams){
    var key=SWAP_ANCHOR[cat];
    var pool=safeFoods(cat, opts.style, opts.allergies);
    if(opts.picks && opts.picks.length){
      var mineOnly=pool.filter(function(f){ return opts.picks.indexOf(f.n)>=0; });
      if(mineOnly.length>=2) pool=mineOnly;
    }
    return pool.map(function(f){
      if(!(f[key]>0)) return null;
      var raw=grams/f[key]; if(raw>(f.max||99)*1.25) return null;
      var m=macrosOf(f, raw); if(m[key]<grams*0.8) return null;
      return {name:f.n, qty:fmtQty(f,null,raw), tier:f.t, kcal:Math.round(m.kcal), p:Math.round(m.p), c:Math.round(m.c), f:Math.round(m.f)};
    }).filter(Boolean).sort(function(a,b){ return (a.tier-b.tier) || (a.kcal-b.kcal); });
  }
  var pm=perMeal||{};
  return {
    protein:{grams:Math.round(pm.protein||0), items:col('protein', pm.protein||30)},
    carb:{grams:Math.round(pm.carbs||0), items:col('carb', pm.carbs||30)},
    fat:{grams:SWAP_FAT_SERVING, items:col('fat', SWAP_FAT_SERVING)}
  };
}

/* ===== SHOPPING LIST + MEAL PREP GUIDE =====
   Built from the member's own meal deck. ONE shopping list covers the example week (PLAN_ROTATION):
     option 1 of every meal days 1-3, option 2 days 4-5, option 3 days 6-7.
   Prep happens in two sessions (PREP_SESSIONS) because cooked food keeps 3-4 days in the fridge
   (USDA FSIS leftovers guidance).
   Meal portions are COOKED amounts; the list converts to what you actually buy. Safe internal
   temperatures follow USDA FSIS. Every conversion here is a buying estimate, and says so. */
var PREP_DAYS=3;
/* The EXAMPLE WEEK (Jayme 2026-09-17: no batch labels in the plan). The plan is one set of meals,
   three options per meal, one shopping list. This is only the suggested way to eat through it. */
var PLAN_ROTATION=[{label:'Option 1', days:'Days 1 to 3',  option:0, count:3, start:1},
                   {label:'Option 2', days:'Days 4 and 5', option:1, count:2, start:4},
                   {label:'Option 3', days:'Days 6 and 7', option:2, count:2, start:6}];
/* Two short prep sessions keep every cooked meal inside the 3 to 4 day fridge window. */
var PREP_SESSIONS=[{label:'Day 1 prep', when:'Day 1', covers:[0]},
                   {label:'Day 4 prep', when:'Day 4', covers:[1,2]}];
var PREP_WAYS=[
  {title:'Easiest: one option at a time',
   lines:['Eat option 1 of every meal for days 1 to 3, option 2 for days 4 and 5, and option 3 for days 6 and 7.',
          'Prep twice: on day 1 make option 1, on day 4 make options 2 and 3.',
          'Repeating a meal for two or three days is the point. Fewer decisions, easier shopping.']},
  {title:'Mix and match',
   lines:['Cook the same foods on the same two prep days, but pack them loose instead of by meal.',
          'Each day, pick any option for any meal. They all hit your numbers.',
          'Best if you get bored easily or your days change a lot.']}
];
function exampleWeek(deck){
  var days=[];
  PLAN_ROTATION.forEach(function(r){
    for(var d=0; d<r.count; d++) days.push({day:r.start+d, option:r.option,
      meals:(deck.slots||[]).filter(function(sl){ return sl.options && sl.options.length; }).map(function(sl){
        var o=sl.options[Math.min(r.option, sl.options.length-1)]; return {slot:sl.name, name:o.name||o.items.join(', ')}; })});
  });
  return days;
}
/* sec = shopping section. buy(total, unitsLabel) turns the COOKED total into a store amount.
   cook = how to batch it. temp = USDA FSIS safe minimum internal temperature where one applies. */
var SHOP_INFO=(function(){
  var lb=function(oz){ return Math.max(0.25, Math.ceil(oz/16*4)/4); };
  var rawMeat=function(cookedOz){ return 'about '+lb(cookedOz/0.75)+' lb raw'; };   // meat and fish lose about 25% cooking
  var n=function(x){ return Math.ceil(x); };
  return {
    'chicken breast':   {sec:'Meat and fish', buy:rawMeat, cook:'Season and bake at 425°F for 20 to 25 minutes.', temp:'165°F'},
    'turkey breast':    {sec:'Meat and fish', buy:rawMeat, cook:'Roast at 375°F, or buy it roasted and slice it.', temp:'165°F'},
    '93% ground turkey':{sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet, breaking it up as it cooks.', temp:'165°F'},
    'white fish (cod or tilapia)':{sec:'Meat and fish', buy:rawMeat, cook:'Bake at 400°F for 12 to 15 minutes.', temp:'145°F'},
    'canned tuna':      {sec:'Meat and fish', buy:function(oz){ return n(oz/4)+' cans (5 oz)'; }, cook:'No cooking. Drain and portion.'},
    'shrimp':           {sec:'Meat and fish', buy:rawMeat, cook:'Sauté 2 to 3 minutes per side until pink and opaque.', temp:'145°F'},
    'salmon':           {sec:'Meat and fish', buy:rawMeat, cook:'Bake at 400°F for 12 to 15 minutes.', temp:'145°F'},
    'sirloin steak':    {sec:'Meat and fish', buy:rawMeat, cook:'Sear or grill, then rest 3 minutes before slicing.', temp:'145°F'},
    '93% ground beef':  {sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet and drain.', temp:'160°F'},
    'chicken thighs':   {sec:'Meat and fish', buy:rawMeat, cook:'Bake at 425°F for 25 to 30 minutes.', temp:'165°F'},
    'pork tenderloin':  {sec:'Meat and fish', buy:rawMeat, cook:'Roast at 425°F for 20 to 25 minutes, rest 3 minutes.', temp:'145°F'},
    'ribeye':           {sec:'Meat and fish', buy:rawMeat, cook:'Sear or grill, then rest 3 minutes.', temp:'145°F'},
    '80/20 ground beef':{sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet and drain.', temp:'160°F'},
    'egg whites':       {sec:'Eggs and dairy', buy:function(c){ return n(c/13)+' carton'+(n(c/13)>1?'s':'')+' (16 oz)'; }, cook:'Bake as egg-white bites at 350°F for 20 minutes, or cook fresh.', temp:'160°F'},
    'whole eggs':       {sec:'Eggs and dairy', buy:function(c){ return n(c/12)+' dozen'; }, cook:'Hard-boil a batch (12 minutes), or cook fresh.', temp:'160°F'},
    'nonfat Greek yogurt':{sec:'Eggs and dairy', buy:function(c){ return n(c/4)+' tub'+(n(c/4)>1?'s':'')+' (32 oz)'; }, cook:'No cooking. Portion into containers.'},
    'low-fat cottage cheese':{sec:'Eggs and dairy', buy:function(c){ return n(c/3)+' tub'+(n(c/3)>1?'s':'')+' (24 oz)'; }, cook:'No cooking. Portion into containers.'},
    'cheese':           {sec:'Eggs and dairy', buy:function(oz){ return n(oz/8)+' block (8 oz)'; }, cook:'Slice or shred and portion.'},
    'butter':           {sec:'Eggs and dairy', buy:function(){ return 'from your pantry'; }},
    'extra-firm tofu':  {sec:'Plant protein', buy:function(oz){ return n(oz/14)+' block'+(n(oz/14)>1?'s':'')+' (14 oz)'; }, cook:'Press, cube and bake at 400°F for 25 minutes.'},
    'tempeh':           {sec:'Plant protein', buy:function(oz){ return n(oz/8)+' package'+(n(oz/8)>1?'s':'')+' (8 oz)'; }, cook:'Slice and pan-sear 4 minutes per side.'},
    'seitan':           {sec:'Plant protein', buy:function(oz){ return n(oz/8)+' package'+(n(oz/8)>1?'s':'')+' (8 oz)'; }, cook:'Slice and sear until browned.'},
    'edamame':          {sec:'Plant protein', buy:function(c){ return n(c/2.5)+' frozen bag'+(n(c/2.5)>1?'s':'')+' (12 oz)'; }, cook:'Steam from frozen for 5 minutes.'},
    'whey protein powder':{sec:'Protein powder', buy:function(sc){ return sc+(sc===1?' scoop':' scoops')+' (check your tub)'; }},
    'plant protein powder':{sec:'Protein powder', buy:function(sc){ return sc+(sc===1?' serving':' servings')+' (check your tub)'; }},
    'protein shake':    {sec:'Protein powder', buy:function(x){ return x+(x===1?' shake':' shakes'); }},
    'potatoes':         {sec:'Carbs and grains', buy:function(c){ return 'about '+lb(c*5.6)+' lb'; }, cook:'Cube and roast at 425°F for 30 to 35 minutes.'},
    'sweet potato':     {sec:'Carbs and grains', buy:function(c){ return 'about '+lb(c*8.5)+' lb'; }, cook:'Cube and roast at 425°F for 35 to 40 minutes.'},
    'oats':             {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c*4)/4+' cups dry'; }, cook:'Make overnight oats in jars, one per breakfast.'},
    'lentils':          {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c/2.5*4)/4+' cups dry'; }, cook:'Simmer 20 to 25 minutes until tender.'},
    'black beans':      {sec:'Carbs and grains', buy:function(c){ return n(c/1.5)+' can'+(n(c/1.5)>1?'s':'')+' (15 oz)'; }, cook:'Rinse and drain.'},
    'chickpeas':        {sec:'Carbs and grains', buy:function(c){ return n(c/1.5)+' can'+(n(c/1.5)>1?'s':'')+' (15 oz)'; }, cook:'Rinse and drain, or roast at 400°F for 25 minutes.'},
    'green peas':       {sec:'Carbs and grains', buy:function(c){ return n(c/2.5)+' frozen bag'+(n(c/2.5)>1?'s':'')+' (12 oz)'; }, cook:'Steam from frozen for 4 minutes.'},
    'corn':             {sec:'Carbs and grains', buy:function(c){ return n(c/2.5)+' frozen bag'+(n(c/2.5)>1?'s':'')+' (12 oz)'; }, cook:'Steam from frozen for 4 minutes.'},
    'butternut squash': {sec:'Carbs and grains', buy:function(c){ return n(c/4)+' medium squash'; }, cook:'Cube and roast at 400°F for 30 minutes.'},
    'white rice':       {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c/3*4)/4+' cups dry'; }, cook:'1 cup dry rice to 2 cups water. Simmer covered 18 minutes.'},
    'brown rice':       {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c/3*4)/4+' cups dry'; }, cook:'1 cup dry rice to 2.5 cups water. Simmer covered 45 minutes.'},
    'quinoa':           {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c/3*4)/4+' cups dry'; }, cook:'Rinse. 1 cup dry to 2 cups water. Simmer 15 minutes.'},
    'whole-wheat pasta':{sec:'Carbs and grains', buy:function(c){ return Math.ceil(c*2)+' oz dry'; }, cook:'Boil 9 to 11 minutes, drain, toss with a little olive oil.'},
    'white pasta':      {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c*2)+' oz dry'; }, cook:'Boil 9 to 11 minutes, drain, toss with a little olive oil.'},
    'sourdough':        {sec:'Carbs and grains', buy:function(x){ return x+' slices (about '+n(x/16)+' loaf)'; }},
    'corn tortilla':    {sec:'Carbs and grains', buy:function(x){ return x+(x===1?' tortilla':' tortillas'); }},
    'bagel':            {sec:'Carbs and grains', buy:function(x){ return x+(x===1?' bagel':' bagels'); }},
    'berries':          {sec:'Fruit', buy:function(c){ return n(c/2)+' pint'+(n(c/2)>1?'s':'')+' (or frozen)'; }, cook:'Wash and portion.'},
    'banana':           {sec:'Fruit', buy:function(x){ return x+(x===1?' banana':' bananas'); }},
    'apple':            {sec:'Fruit', buy:function(x){ return x+(x===1?' apple':' apples'); }},
    '96% ground beef':  {sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet and drain.', temp:'160°F'},
    '90% ground beef':  {sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet and drain.', temp:'160°F'},
    'ground bison':     {sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet, breaking it up as it cooks.', temp:'160°F'},
    'ground chicken':   {sec:'Meat and fish', buy:rawMeat, cook:'Brown in a skillet, breaking it up as it cooks.', temp:'165°F'},
    'eye of round steak':{sec:'Meat and fish', buy:rawMeat, cook:'Sear hot and fast, rest 3 minutes, slice thin against the grain.', temp:'145°F'},
    'flank steak':      {sec:'Meat and fish', buy:rawMeat, cook:'Grill or sear, rest 5 minutes, slice thin against the grain.', temp:'145°F'},
    'filet mignon':     {sec:'Meat and fish', buy:rawMeat, cook:'Sear, finish in a 400°F oven, rest 5 minutes.', temp:'145°F'},
    'NY strip steak':   {sec:'Meat and fish', buy:rawMeat, cook:'Sear or grill, then rest 3 minutes.', temp:'145°F'},
    'pork chop':        {sec:'Meat and fish', buy:rawMeat, cook:'Sear 4 to 5 minutes a side, rest 3 minutes.', temp:'145°F'},
    'canned chicken':   {sec:'Meat and fish', buy:function(oz){ return n(oz/4)+' cans (5 oz)'; }, cook:'No cooking. Drain and portion.'},
    'deli turkey':      {sec:'Meat and fish', buy:function(oz){ return n(oz/8)+' package'+(n(oz/8)>1?'s':'')+' (8 oz)'; }, cook:'No cooking. Portion into containers.'},
    'beef jerky':       {sec:'Meat and fish', buy:function(oz){ return n(oz/3)+' bag'+(n(oz/3)>1?'s':'')+' (about 3 oz)'; }},
    '2% Greek yogurt':  {sec:'Eggs and dairy', buy:function(c){ return n(c/4)+' tub'+(n(c/4)>1?'s':'')+' (32 oz)'; }, cook:'No cooking. Portion into containers.'},
    'pinto beans':      {sec:'Carbs and grains', buy:function(c){ return n(c/1.5)+' can'+(n(c/1.5)>1?'s':'')+' (15 oz)'; }, cook:'Rinse and drain.'},
    'kidney beans':     {sec:'Carbs and grains', buy:function(c){ return n(c/1.5)+' can'+(n(c/1.5)>1?'s':'')+' (15 oz)'; }, cook:'Rinse and drain.'},
    'barley':           {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c/3*4)/4+' cups dry'; }, cook:'1 cup dry to 3 cups water. Simmer covered 40 to 45 minutes.'},
    'couscous':         {sec:'Carbs and grains', buy:function(c){ return Math.ceil(c/3*4)/4+' cups dry'; }, cook:'Pour boiling water over, cover 5 minutes, fluff.'},
    'cream of rice':    {sec:'Carbs and grains', buy:function(){ return 'one box covers it'; }, cook:'Cook fresh each morning, about 1 minute.'},
    'popcorn':          {sec:'Carbs and grains', buy:function(){ return 'one bag of kernels covers it'; }},
    'whole-wheat bread':{sec:'Carbs and grains', buy:function(x){ return x+' slices (about '+n(x/18)+' loaf)'; }},
    'English muffin':   {sec:'Carbs and grains', buy:function(x){ return x+(x===1?' muffin':' muffins'); }},
    'rice cakes':       {sec:'Carbs and grains', buy:function(){ return 'one sleeve covers it'; }},
    'flour tortilla':   {sec:'Carbs and grains', buy:function(x){ return x+(x===1?' tortilla':' tortillas'); }},
    'granola':          {sec:'Carbs and grains', buy:function(){ return 'one bag covers it'; }},
    'avocado':          {sec:'Fats, nuts and extras', buy:function(x){ return n(x)+(n(x)===1?' avocado':' avocados'); }, cook:'Cut fresh each day so it stays green.'},
    'olive oil':        {sec:'Fats, nuts and extras', buy:function(){ return 'from your pantry'; }}
  };
})();
/* Buying amounts for foods weighed in grams. Cooked grains convert back to dry with the usual
   cooked-to-dry ratios (white rice about 2.6x, pasta 2.5x). Package sizes are the common US ones. */
(function(){
  var n=function(x){ return Math.max(1, Math.ceil(x)); }, lb=function(g){ return Math.max(0.25, Math.ceil(g/453.6*4)/4); };
  var pk=function(size, word){ return function(g){ var k=n(g/size); return k+' '+word.replace('#', k>1?'s':''); }; };
  var dry=function(ratio){ return function(g){ return 'about '+Math.ceil(g/ratio/10)*10+' g dry'; }; };
  var G={
    'potatoes':function(g){ return 'about '+lb(g)+' lb raw'; }, 'sweet potato':function(g){ return 'about '+lb(g)+' lb raw'; },
    'butternut squash':function(g){ return n(g/700)+' medium squash'; },
    'oats':function(g){ return g<=1100 ? 'one canister covers it' : n(g/1100)+' canisters'; },
    'lentils':dry(2.6), 'white rice':dry(2.6), 'brown rice':dry(3.2), 'quinoa':dry(3.3), 'couscous':dry(2.7), 'barley':dry(2.75),
    'whole-wheat pasta':dry(2.5), 'white pasta':dry(2.5),
    'black beans':pk(240,'can# (15 oz)'), 'pinto beans':pk(240,'can# (15 oz)'), 'kidney beans':pk(240,'can# (15 oz)'), 'chickpeas':pk(240,'can# (15 oz)'),
    'green peas':pk(340,'frozen bag# (12 oz)'), 'corn':pk(340,'frozen bag# (12 oz)'), 'edamame':pk(340,'frozen bag# (12 oz)'),
    'nonfat Greek yogurt':pk(907,'tub# (32 oz)'), '2% Greek yogurt':pk(907,'tub# (32 oz)'), 'low-fat cottage cheese':pk(680,'tub# (24 oz)'),
    'cheese':pk(227,'block# (8 oz)'),
    'whey protein powder':function(g){ return Math.ceil(g)+' g (check your tub)'; }, 'plant protein powder':function(g){ return Math.ceil(g)+' g (check your tub)'; },
    'berries':pk(340,'pint# (or a frozen bag)'), 'raspberries':pk(170,'container# (6 oz)'), 'blackberries':pk(170,'container# (6 oz)'),
    'strawberries':pk(454,'container# (1 lb)'), 'blueberries':pk(340,'pint#')
  };
  Object.keys(GRAMS_PER_UNIT).forEach(function(name){
    if(Object.prototype.hasOwnProperty.call(COUNTABLE, name)) return;   // counted foods keep their count-based buying line
    var info=SHOP_INFO[name]||(SHOP_INFO[name]={});
    if(G[name]) info.buy=G[name];
    else { var f=foodByName(name)||{};
      info.buy = /butter$|oil$/.test(name) && !/nut|seed|peanut|almond/.test(name) ? function(){ return 'from your pantry'; } : f.cat==='fat' ? function(){ return 'one jar or bag covers it'; } : function(g){ return g>=150 ? 'about '+lb(g)+' lb' : ''; }; }
  });
  var cook={'white rice':'1 part dry rice to 2 parts water. Simmer covered 18 minutes.', 'brown rice':'1 part dry rice to 2.5 parts water. Simmer covered 45 minutes.',
    'quinoa':'Rinse. 1 part dry to 2 parts water. Simmer 15 minutes.', 'barley':'1 part dry to 3 parts water. Simmer covered 40 to 45 minutes.'};
  Object.keys(cook).forEach(function(k){ if(SHOP_INFO[k]) SHOP_INFO[k].cook=cook[k]; });
})();
var VEG_SOLD={cucumber:{oz:8,each:'cucumbers'}, tomatoes:{oz:5,each:'tomatoes'}, peppers:{oz:6,each:'bell peppers'}};
var VEG_RAW={spinach:1,'salad greens':1,cucumber:1,tomatoes:1,cabbage:1,peppers:1,carrots:1};   // eaten raw, just wash and chop

function foodSection(name){
  var cats={protein:null, carb:'Carbs and grains', fat:'Fats, nuts and extras', fruit:'Fruit'};
  for(var c in cats){ var f=(FOOD_DB[c]||[]).filter(function(x){ return x.n===name; })[0];
    if(f){ if(c!=='protein') return cats[c]; return f.k==='plant' ? 'Plant protein' : (f.k==='dairy'||f.k==='egg') ? 'Eggs and dairy' : 'Meat and fish'; } }
  return '';
}
function shopRound(x, u){
  if(u==='g') return Math.ceil(x/5)*5;
  if(u==='oz') return Math.ceil(x*2)/2;
  if(u==='tbsp') return Math.ceil(x);
  if(!u) return Math.ceil(x*4)/4;
  return Math.ceil(x*4)/4;
}
/* Everything eaten in one batch: option index `option` of every meal, for `days` days, plus
   one snack a day. Returns {totals:{name:{qty,u,whole,veg,cups}}, meals:[{slot, items, parts}]} */
function batchTotals(deck, option, days, withSnack, into){
  var totals=into||{}, meals=[];
  (deck.slots||[]).forEach(function(sl){
    if(!sl.options||!sl.options.length) return;
    var o=sl.options[Math.min(option, sl.options.length-1)];
    meals.push({slot:sl.name, name:o.name, recipe:o.recipe, items:o.items, parts:o.parts||[], cal:o.cal, protein:o.protein});
    (o.parts||[]).forEach(function(pt){ addPart(totals, pt, days); });
  });
  if(withSnack && deck.companions && deck.companions.length){
    var c=deck.companions[option % deck.companions.length];
    meals.push({slot:'Snack', name:c.name, recipe:c.recipe, items:c.items, parts:c.parts||[], cal:c.cal, protein:c.protein});
    (c.parts||[]).forEach(function(pt){ addPart(totals, pt, days); });
  }
  return {totals:totals, meals:meals};
}
function addPart(totals, pt, days){
  /* A recipe weighs its chicken raw and its rice dry; the core foods are counted cooked. Put both on the
     same basis before adding, so the buying amount is right. */
  if(pt.recipe && pt.st && stateName(pt.n)!==pt.n) pt=Object.assign({}, pt, {n:stateName(pt.n), st:partState(pt), sv:1});   // "cooked quinoa" and "quinoa" are one line
  if(!pt.veg && !pt.shake && (pt.u==='oz'||pt.u==='g')){
    var cf=foodByName(pt.n), k28=pt.u==='oz'?28.35:1;
    if(cf && cf.u===pt.u){ if(partState(pt)!==dbState(cf)) pt=Object.assign({}, pt, {units:dbGrams(pt, pt.units*k28)/k28, st:dbState(cf), sv:1}); }
    else if(pt.recipe){ var sg=shopGrams(pt.n, partState(pt), pt.units); pt=Object.assign({}, pt, {units:sg.g, st:sg.st, sv:1}); }
  }
  if(pt.u==='ea') pt={n:pt.n, units:pt.units, u:'', whole:true, sec:pt.sec, recipe:pt.recipe, gpe:pt.gpe, st:partState(pt), sv:1};
  var k=pt.n;
  /* the plain side (grams) and the recipe (counted) are the same cucumber: add them by weight */
  if(pt.veg){ var tv=totals[k], ge=tv && !tv.veg && !tv.u && (tv.gpe || RECIPE_UNIT_G.each[k] || 0);
    if(ge){ tv.qty=tv.qty*ge; tv.u='g'; tv.whole=false; tv.veg=true; }
    else if(tv && !tv.veg && tv.u!=='g') k=pt.n+' (g)'; }
  else if(totals[k] && totals[k].veg && !pt.u && (pt.gpe || RECIPE_UNIT_G.each[k])) pt=Object.assign({}, pt, {units:(pt.units||0)*(pt.gpe||RECIPE_UNIT_G.each[k]), u:'g', whole:false});
  if(totals[k] && !totals[k].veg && !pt.veg && !pt.shake && (totals[k].u||'')!==(pt.u||'')){
    var each=/cherry tomato/.test(pt.n)?0.6:(/olives/.test(pt.n)?0.14:0), tb=/green onion/.test(pt.n)?2:0;
    var eg=(typeof RECIPE_UNIT_G!=='undefined' && RECIPE_UNIT_G.each[pt.n]) || 0;   // a counted vegetable weighed elsewhere
    var conv={'g>':eg?1/eg:0, '>g':eg, '>oz':each, 'oz>':each?1/each:0, '>tbsp':tb, 'tbsp>':tb?1/tb:0, 'tsp>tbsp':1/3, 'tbsp>tsp':3, 'tbsp>oz':0.5, 'oz>tbsp':2, 'cup>oz':8, 'oz>cup':0.125};
    var r=conv[(pt.u||'')+'>'+(totals[k].u||'')];
    if(r && !(pt.u==='cup' && /oil|milk/.test(pt.n))){ pt={n:pt.n, units:(pt.units||0)*r, u:totals[k].u, whole:pt.whole, sec:pt.sec, recipe:pt.recipe, st:partState(pt), sv:1}; }
  }
  if(totals[k] && !totals[k].veg && !pt.veg && !pt.shake && (totals[k].u||'')!==(pt.u||'')) k=pt.n+' ('+(pt.u||'each')+')';
  var t=totals[k]||(totals[k]={qty:0, u:pt.u||'', whole:!!pt.whole, veg:!!pt.veg, shake:!!pt.shake, sec:pt.sec||'', recipe:pt.recipe||'', st:partState(pt), gpe:pt.gpe||0});
  if(pt.veg) t.qty+=(pt.grams||vegGrams(pt.n, pt.cups))*days;
  else if(pt.shake) t.qty+=days;
  else t.qty+=(pt.units||0)*days;
}
function shopAmount(name, t){
  var info=SHOP_INFO[name]||{};
  if(t.shake) return Math.ceil(t.qty)+(Math.ceil(t.qty)===1?' shake':' shakes');
  if(t.whole || !t.u){
    var q=t.whole ? Math.ceil(t.qty) : Math.ceil(t.qty*4)/4;
    if(t.u) return q+' '+pluralUnit(t.u,q);
    return (t.whole ? q : 'about '+Math.ceil(t.qty))+(name==='avocado'?(Math.ceil(t.qty)===1?' avocado':' avocados'):'');
  }
  if(t.u==='tsp' && t.qty>=3) return (Math.ceil(t.qty/3*2)/2)+' tbsp';
  var v=shopRound(t.qty, t.u);
  if(t.u==='taste') return 'to taste';
  if(t.u==='ea') return Math.ceil(t.qty*4)/4+'';
  var sw=t.st?' '+t.st:'';
  if(t.u==='g') return v+' g'+sw+(v>=454 ? ' (about '+(Math.ceil(v/453.6*4)/4)+' lb)' : '');
  if(t.u==='oz' && t.recipe) return v+' oz'+sw+(v>=16 ? ' (about '+(Math.ceil(v/16*4)/4)+' lb)' : '');
  if(t.u==='oz') return v+' oz'+sw;
  return v+' '+pluralUnit(t.u, v);
}
var NO_COOK=/^(No cooking|Wash and portion|Cut fresh|Slice or shred|Rinse and drain\.$)/;
/* deck = generateMealOptions() output. opts.option = which batch (0 A, 1 B, 2 day 7); opts.days. */
function shoppingList(deck, opts){
  opts=opts||{};
  var option=opts.option||0, days=opts.days||PREP_DAYS;
  var bt;
  if(opts.week){
    /* ONE list for the whole week: every batch in the rotation, added together. */
    bt={totals:{}, meals:[]};
    PLAN_ROTATION.forEach(function(rr){
      var b=batchTotals(deck, rr.option, rr.count, opts.snack!==false, bt.totals);
      b.meals.forEach(function(m){ m.batch=rr.label; bt.meals.push(m); });
    });
    days=PLAN_ROTATION.reduce(function(a,rr){ return a+rr.count; }, 0);
  } else bt=batchTotals(deck, option, days, opts.snack!==false);
  var order=['Meat and fish','Plant protein','Eggs and dairy','Protein powder','Carbs and grains','Fruit','Vegetables','Fats, nuts and extras','Pantry and spices'];
  var secs={};
  Object.keys(bt.totals).forEach(function(name){
    var t=bt.totals[name], info=SHOP_INFO[name]||{}, sec, need, buy='';
    if(t.veg){
      sec='Vegetables';
      var oz=t.qty/28.35;
      need=Math.ceil(t.qty/5)*5+' g raw';
      buy=VEG_SOLD[name] ? Math.ceil(oz/VEG_SOLD[name].oz)+' '+VEG_SOLD[name].each : 'about '+Math.max(0.5, Math.ceil(oz/16*2)/2)+' lb (fresh or frozen)';
    } else {
      sec=info.sec||t.sec||foodSection(name)||'Fats, nuts and extras';
      var q=(t.whole||t.shake) ? Math.ceil(t.qty) : shopRound(t.qty, t.u);
      need=shopAmount(name, t);
      var dbf=foodByName(name), sameUnit=!dbf || (dbf.u||'')===(t.u||'');
      buy=(/\boil\b/.test(name) && t.u==='g') ? 'from your pantry' : (info.buy && sameUnit) ? info.buy(q) : ((t.u==='tbsp'||t.u==='tsp') ? 'one jar or bag covers it' : '');
    }
    (secs[sec]=secs[sec]||[]).push({name:name, need:String(need), buy:buy});
  });
  var r=opts.week ? {label:'The week'} : PLAN_ROTATION[Math.min(option, PLAN_ROTATION.length-1)];
  return {label:r.label, days:days, option:option, meals:bt.meals.map(function(m){ return {slot:m.slot, batch:m.batch||r.label, name:m.name||m.items.join(', ')}; }),
    sections:order.filter(function(s){ return secs[s]; }).map(function(s){
      return {name:s, items:secs[s].sort(function(a,b){ return a.name<b.name?-1:1; })}; }),
    note:'Every amount says raw, cooked or dry. Buy meat by its raw weight and grains by their dry weight. The buying amounts are estimates, rounded up so you never come up short.'};
}
/* A prep session for one batch: what to cook, how, safe temperatures, then how to pack it. */
function prepGuide(deck, opts){
  opts=opts||{};
  var option=opts.option||0, days=opts.days||PREP_DAYS, bt, session=null;
  if(opts.session!=null){
    session=PREP_SESSIONS[opts.session];
    bt={totals:{}, meals:[]}; days=0;
    session.covers.forEach(function(ri){
      var rr=PLAN_ROTATION[ri], b=batchTotals(deck, rr.option, rr.count, opts.snack!==false, bt.totals);
      b.meals.forEach(function(m){ m.days=rr.count; m.forDays=rr.days; bt.meals.push(m); });
      days+=rr.count;
    });
  } else bt=batchTotals(deck, option, days, opts.snack!==false);
  var cookLines=[], noCook=[], vegRoast=[], vegRaw=[];
  Object.keys(bt.totals).forEach(function(name){
    var t=bt.totals[name], info=SHOP_INFO[name]||{};
    if(t.recipe) return;
    if(t.veg){ (VEG_RAW[name]?vegRaw:vegRoast).push(name); return; }
    if(t.shake){ noCook.push('Protein shakes: mix fresh each day.'); return; }
    var amt=shopAmount(name, t);
    if(!info.cook){ noCook.push(name+', '+amt+'.'); return; }
    if(NO_COOK.test(info.cook)){ noCook.push(name+', '+amt+'. '+info.cook.replace(/^No cooking\.\s*/,'')); return; }
    cookLines.push({name:name, amount:amt, how:info.cook, temp:info.temp||''});
  });
  var protein=cookLines.filter(function(l){ return /Meat and fish|Plant protein|Eggs and dairy/.test((SHOP_INFO[l.name]||{}).sec||''); });
  var carbs=cookLines.filter(function(l){ return protein.indexOf(l)<0; });
  var steps=[];
  var recipes=bt.meals.filter(function(m){ return m.recipe && m.recipe.how; });
  if(recipes.length) steps.push({title:'Make the recipes', lines:recipes.map(function(m){
    var dd=m.days||days; return m.name+' ('+dd+' '+(dd===1?'serving':'servings')+'): '+m.recipe.how; })});
  if(protein.length) steps.push({title:'Cook your proteins', lines:protein.map(function(l){
    return l.name+', '+l.amount+'. '+l.how+(l.temp?' Cook to '+l.temp+' inside.':''); })});
  if(carbs.length) steps.push({title:'Cook your carbs', lines:carbs.map(function(l){ return l.name+', '+l.amount+'. '+l.how; })});
  if(vegRoast.length) steps.push({title:'Roast your vegetables', lines:['Chop '+vegRoast.join(', ')+'. Toss with 5 g of olive oil and roast at 425°F for 20 to 25 minutes.']});
  if(vegRaw.length) steps.push({title:'Wash and chop the fresh vegetables', lines:['Wash, dry and chop '+vegRaw.join(', ')+'. Store in a sealed container with a paper towel.']});
  if(noCook.length) steps.push({title:'Portion the no-cook foods', lines:noCook});
  var containers=bt.meals.filter(function(m){ return !/shake/i.test(m.slot); }).map(function(m){ return {slot:m.slot, name:m.name, count:m.days||days, forDays:m.forDays||'', items:m.items, cal:m.cal, protein:m.protein}; });
  steps.push({title:'Pack your containers', lines:containers.map(function(c){
    return c.count+' '+c.slot.toLowerCase()+' '+(c.count===1?'container':'containers')+(c.name?' of '+c.name:'')+(c.forDays?' ('+c.forDays.toLowerCase()+')':'')+'.'; })});
  var r=session ? {label:session.label} : PLAN_ROTATION[Math.min(option, PLAN_ROTATION.length-1)];
  return {label:r.label, days:days, option:option, steps:steps, containers:containers, ways:PREP_WAYS,
    storage:['Get cooked food into the fridge within 2 hours.',
             'Eat it within 3 to 4 days. That is why you prep twice a week.',
             'Want to cook once for longer? Freeze the later containers and move them to the fridge the night before.'],
    source:'Cooking temperatures and storage times follow USDA Food Safety and Inspection Service guidance.'};
}

/* ===== LINK TO THE SYSTEM DOCUMENT =====
   system/index.html builds the full member document (meals, shopping lists, prep guides, swaps,
   restaurant orders) and saves it as a PDF. Callers pass the member's inputs and open the link.
   inp = {name, cal, pro, carbG, fatG, phase, freq, shake, style, allergies[], protein[], carb[], fat[], veg[], restaurants[]} */
/* ===== THE MACRO FREEDOM FRAMEWORK =====
   Two free meals a week are built into the Lean number (goal weight x 12, Dec 12 2026). A free meal REPLACES a
   meal, it never adds on top. Want more than two? Every extra free meal costs 100 calories a day
   for that week, and the plan is rebuilt at the lower number, so the portions come down with it.
   On a free meal the only target is 600 to 800 calories. Protein and produce still count that day. */
var MACRO_FREEDOM={included:2, cutPerExtra:100, mealCal:[600,800], max:4};
/* THE 85% STANDARD (Jayme 2026-09-18). Numbers only change when she is at least 85% consistent.
   100% consistent in effort, 85% consistent in hitting the numbers. One shared wording, used by the
   system document and the dashboard so they never disagree. */
var CONSISTENCY_STANDARD={
  pct:85,
  headline:'We only adjust your numbers when you are at least 85% consistent.',
  subline:'100% consistent in effort. 85% consistent in hitting your numbers.',
  looksLike:['Every meal tracked, including the free meals and the misses.',
             'Your meals on plan: three meals a day plus your two free meals is about 90%.',
             'Calories within about 100 of your target.',
             'Protein within 5 to 10 grams of your target, every day.',
             'Steps within about 1,000 of your goal.',
             'Your training sessions done.'],
  under:'Under 85%, we hold your numbers and build consistency first. The plan is not the problem yet.'
};
/* YOUR OWN FOOD (Jayme 2026-09-19). Any food she likes can go in a meal, even a packaged one like
   breaded chicken tenders, by following one order: protein first, subtract, fill the rest.
   ownFoodFit() is the math, OWN_FOOD the shared teaching (system document + dashboard), and
   diaryLabels() the Cronometer diary-group names that carry each meal's numbers. */
var OWN_FOOD={
  steps:['Know the meal\'s numbers. They are on your diary group label (below).',
         'Protein first. Log enough of your food to hit the meal\'s protein, within 5 to 10 grams.',
         'Subtract. Take that food\'s calories away from the meal\'s calories.',
         'Fill the rest. Use carbs, fat and vegetables from your swap guide until the meal lands within about 50 calories.'],
  proteinCheck:'The protein check: a lean protein gives you at least 10 grams of protein for every 100 calories. Breaded, fried and packaged proteins usually give less, so the breading counts as part of your carbs and leaves less room for everything else. If your food falls under 10, let it cover about half the meal\'s protein and close the gap with a lean protein like Greek yogurt, egg whites or a shake.',
  cronometer:['Rename your diary groups with each meal\'s numbers, like the labels above. In Cronometer on the web that is under More, then Display. On your phone it is Settings, then Diary.',
              'Log the meal from your plan with the Log it in Cronometer link.',
              'To swap, delete the protein and add yours. Scan the barcode, or add it as a custom food straight from the label.',
              'Change the amount until the group\'s protein matches its label. Then adjust the carbs and fat until the calories do too.',
              'When your plan changes, you only rename the labels. Everything else stays the same.'],
  gold:'Diary groups come with Cronometer Gold. On the free version, save each meal as a custom meal with its numbers in the name instead.'
};
function ownFoodFit(meal, food){
  /* meal {calories, protein}; food {cal, protein} per serving. How much hits the protein and what is left. */
  var mc=+meal.calories||0, mp=+meal.protein||0, fc=+food.cal||0, fp=+food.protein||0;
  if(!(fc>0) || !(fp>0) || !(mp>0)) return null;
  var servings=Math.round(mp/fp*4)/4, cal=Math.round(servings*fc), pro=Math.round(servings*fp);
  var density=fp/fc*100, heavy=density<10;
  var r={servings:servings, calories:cal, protein:pro, left:Math.round(mc-cal), density:Math.round(density*10)/10, lean:density>=10, heavy:heavy};
  if(heavy){ /* half the meal's protein from this food, the rest from a lean booster */
    var hs=Math.max(0.5, Math.round(mp*0.5/fp*4)/4), hp=Math.round(hs*fp), gap=Math.max(0, mp-hp);
    var yog=Math.round(gap/0.103/5)*5; /* nonfat Greek yogurt, USDA 10.3 g protein per 100 g, 59 cal */
    r.half={servings:hs, calories:Math.round(hs*fc), protein:hp, gap:gap, yogurtG:yog, yogurtCal:Math.round(yog*0.59), left:Math.round(mc-hs*fc-yog*0.59)};
  }
  return r;
}
function diaryLabels(split, deck){
  /* When the deck is handed in, label each meal with ITS OWN numbers: a two-meal day is split
     unevenly, so one average for both would not match what is on her plate. */
  var s=split||{}, pm=s.perMeal||{}, out=[];
  var slots=(deck&&deck.slots||[]).filter(function(sl){ return !/shake/i.test(sl.name); });
  if(slots.length){
    slots.forEach(function(sl){
      var t=sl.target||{}, cal=Math.round((t.protein||0)*4+(t.carbs||0)*4+(t.fat||0)*9);
      out.push(sl.name+' · '+cal+' cal · '+Math.round(t.protein||0)+' g protein');
    });
  } else {
    out=(s.names||[]).map(function(n){ return n+' · '+pm.calories+' cal · '+pm.protein+' g protein'; });
  }
  if(s.shake) out.push('Protein Shake · '+s.shake.calories+' cal · '+s.shake.protein+' g protein');
  return out;
}
/* NUTRIENT FOCUS (Jayme 2026-09-19). When her bloodwork or genetic report flags a nutrient, the system
   meets it with food first and names a supplement option second. General wellness education only:
   we never read labs or set doses, her provider does. Supplement options follow brand_engine 6.6b
   (Thorne by product, Huel as the all-in-one). DRAFT content for Jayme's review; the Lumyn genetic
   report will map onto these same keys. */
var NUTRIENT_GUIDE={
  'vitamin D':{foods:['salmon','whole eggs','sardines','canned tuna','mushrooms'],
    food:'Salmon, eggs and sardines carry the most. Food alone rarely covers a low vitamin D, so sunlight and a supplement usually do the heavy lifting.',
    supp:'Vitamin D3, often paired with K2 (Thorne D/K2).'},
  'vitamin B12':{foods:['sirloin steak','96% ground beef','salmon','canned tuna','whole eggs','nonfat Greek yogurt','low-fat cottage cheese','shrimp'],
    food:'B12 comes almost entirely from animal foods: beef, fish, eggs and dairy. Plant-based eaters need a supplement or fortified foods.',
    supp:'Vitamin B12 as methylcobalamin (Thorne B12).'},
  'iron':{foods:['sirloin steak','96% ground beef','ground bison','flank steak','lentils','black beans','chickpeas','spinach'],
    food:'Red meat carries the iron your body absorbs best. Beans, lentils and spinach help more when you eat them with vitamin C, like berries, peppers or an orange. Keep coffee and tea an hour away from those meals.',
    supp:'Iron only when your provider confirms you are low, because iron can build up. A gentle form like iron bisglycinate (Thorne Iron Bisglycinate).'},
  'folate':{foods:['spinach','lentils','black beans','chickpeas','asparagus','avocado','orange','broccoli'],
    food:'Leafy greens, beans, lentils, asparagus and avocado are the richest sources.',
    supp:'Methylfolate, the active form, especially if your genetics show you convert folate slowly (Thorne 5-MTHF, or a multivitamin that uses methylfolate).'},
  'magnesium':{foods:['pumpkin seeds','almonds','cashews','spinach','black beans','dark chocolate','edamame','avocado'],
    food:'Pumpkin seeds, almonds, cashews, spinach and beans carry the most. A square of dark chocolate counts.',
    supp:'Magnesium glycinate, the gentle form, often taken in the evening (Thorne Magnesium Bisglycinate).'},
  'omega-3':{foods:['salmon','sardines','chia seeds','walnuts','flaxseed','hemp seeds'],
    food:'Two fish meals a week, salmon or sardines, plus chia, flax or walnuts on the other days.',
    supp:'Fish oil (Thorne), already part of the Foundations bundle.'},
  'calcium':{foods:['nonfat Greek yogurt','2% Greek yogurt','low-fat cottage cheese','cheese','milk','extra-firm tofu','sardines'],
    food:'Greek yogurt, cottage cheese, cheese and calcium-set tofu. Two dairy servings a day covers most people.',
    supp:'Food first. If you cannot get there with food, your provider can suggest a calcium supplement and how much.'},
  'zinc':{foods:['sirloin steak','96% ground beef','ground bison','pumpkin seeds','cashews','chickpeas','whole eggs','shrimp'],
    food:'Beef and bison lead, then pumpkin seeds, cashews and chickpeas.',
    supp:'Zinc picolinate (Thorne Zinc Picolinate). Long-term zinc is best taken with your provider in the loop.'},
  /* vitamin A + E added 2026-11-03 for the Lumyn panel (BCMO1 = slow plant beta-carotene conversion,
     so lean on ready-made vitamin A from animal foods; the vitamin E finding is food-first). */
  'vitamin A':{foods:['whole eggs','salmon','cheese','nonfat Greek yogurt','sweet potato','cantaloupe','mango','spinach'],
    food:'Your body may turn the beta-carotene in orange and green plants into vitamin A more slowly, so the ready-made kind in eggs, dairy and fish does more of the work. Keep the sweet potato, mango and greens too.',
    supp:'Food first. Most multivitamins carry some ready-made vitamin A; anything beyond that is a provider conversation, because vitamin A builds up.'},
  'vitamin E':{foods:['almonds','sunflower seeds','avocado','olive oil','peanut butter','spinach','salmon'],
    food:'Almonds and sunflower seeds lead by a mile. A small handful most days, plus olive oil and avocado, covers it.',
    supp:'Food first. Bigger is not better with vitamin E, so any supplement goes through your provider.'}
};
var NUTRIENT_NOTE={
  how:'Your genetics show what you tend toward. Your bloodwork shows where you are right now. Together they tell us which nutrients to build into your food on purpose, and when a supplement makes sense.',
  provider:'This is general education, not medical advice. Your provider reads your labs and sets any dose. Legacy Performance may earn from partner links (Thorne, Huel, Equip).',
  huel:'On Huel every day? It carries 27 vitamins and minerals, so skip a separate multivitamin. Huel or a multi, not both.'
};
/* Flagged nutrients from an intake row: its own column if the sheet has one, else the Notes line. */
function nutrientsFromIntake(row){ row=row||{}; var v=row.lowNutrients||row['Low nutrients']||row['Flagged low']||'';
  if(!v){ var m=String(row.Notes||row.notes||'').match(/Flagged low:\s*([^|]+)/i); if(m) v=m[1]; }
  return nutrientKeys(v); }
/* Bloodwork → food focus (Jayme 2026-09-29): out-of-range markers become the same nutrient flags the
   genetics intake uses, so the meal engine leans the plan toward the right foods. Food-first, sex-neutral,
   conservative thresholds; the provider still reads the labs and sets any dose (NUTRIENT_NOTE.provider). */
function nutrientsFromBloodwork(bw){
  bw=bw||{}; var out=[];
  function n(v){ v=parseFloat(v); return isFinite(v)?v:null; }
  var vd=n(bw.vitd), fe=n(bw.ferritin), b12=n(bw.b12), crp=n(bw.crp), tg=n(bw.trig);
  if(vd!=null  && vd<30)   out.push('vitamin D');    // 25-OH < 30 ng/mL = insufficient
  if(fe!=null  && fe<50)   out.push('iron');         // ferritin < 50 ng/mL = low stores
  if(b12!=null && b12<400) out.push('vitamin B12');  // functional low < 400 pg/mL
  if((crp!=null && crp>1.0) || (tg!=null && tg>150)) out.push('omega-3');  // inflammation / high triglycerides
  return nutrientKeys(out);
}
/* Genetic Blueprint report (genetic-blueprint-manager skill, schema v1) → the same nutrient flags. */
function nutrientsFromGenetics(rep){ return nutrientKeys((rep&&rep.nutrients)||[]); }
function nutrientKeys(list){
  var map={'vitamin d':'vitamin D','d':'vitamin D','b12':'vitamin B12','vitamin b12':'vitamin B12','iron':'iron','ferritin':'iron','iron/ferritin':'iron',
    'folate':'folate','folic acid':'folate','mthfr':'folate','magnesium':'magnesium','omega-3':'omega-3','omega 3':'omega-3','calcium':'calcium','zinc':'zinc',
    'vitamin a':'vitamin A','a':'vitamin A','beta-carotene':'vitamin A','vitamin e':'vitamin E','e':'vitamin E'};
  return (Array.isArray(list)?list:String(list||'').split(/[,|;]/)).map(function(x){ return map[String(x).trim().toLowerCase()]; })
    .filter(function(k, i, a){ return k && a.indexOf(k)===i; });
}
function nutrientFocus(list, deck, sel){
  sel=sel||{};
  var ok=function(f){
    var all=['protein','carb','fat','fruit'].reduce(function(a,c){ return a.concat((FOOD_DB[c]||[]).map(function(x){ return x.n; })); }, []);
    if(all.indexOf(f)>=0){ return ['protein','carb','fat','fruit'].some(function(c){ return safeFoods(c, sel.style, sel.allergies).some(function(x){ return x.n===f; }); }); }
    if(/vegan|vegetarian/i.test(sel.style||'') && /sardine|salmon|tuna|shrimp|beef|bison|steak/.test(f)) return false;
    if(/vegan/i.test(sel.style||'') && /egg|yogurt|cheese|milk/.test(f)) return false;
    return true; };
  /* which flagged nutrients, the foods already in her plan that carry each, and what else to add */
  var inPlan={};
  ((deck&&deck.slots)||[]).concat((deck&&deck.companions)?[{options:deck.companions}]:[]).forEach(function(sl){
    (sl.options||[]).forEach(function(o){ (o.parts||[]).forEach(function(pt){ inPlan[String(pt.n).toLowerCase()]=1; }); });
  });
  return nutrientKeys(list).map(function(k){
    var g=NUTRIENT_GUIDE[k], has=g.foods.filter(function(f){ return inPlan[f.toLowerCase()] || Object.keys(inPlan).some(function(n){ return n.indexOf(f.toLowerCase())>=0; }); });
    return {key:k, food:g.food, supp:g.supp, inPlan:has, add:g.foods.filter(function(f){ return has.indexOf(f)<0 && ok(f); }).slice(0,4)};
  });
}
function freedomPlan(pfs, freeMeals, sex){
  var n=Math.max(MACRO_FREEDOM.included, Math.min(MACRO_FREEDOM.max, +freeMeals||MACRO_FREEDOM.included));
  var extra=n-MACRO_FREEDOM.included, cut=extra*MACRO_FREEDOM.cutPerExtra;
  var out=macrosFrom(Math.max(1000, (+pfs.calories||0)-cut), +pfs.protein||0, sex);
  return {freeMeals:n, extra:extra, cut:cut, base:Math.round(+pfs.calories||0), pfs:out,
    rules:['A free meal replaces a meal, it never adds on top.',
           'On a free meal the only number is 600 to 800 calories. Nothing else to count.',
           'Protein and produce still count that day. Those two never flex.',
           'Forecast on Sunday. Count the week\'s free meals going in, never discover them as they happen.']};
}
/* FREE-MEAL DAY structure (Macro Freedom). The free meal (600-800 cal, composed freely) REPLACES the
   third meal, so the structured eating shifts to TWO meals + a protein shake. Those carry the full
   protein floor and land the LOW end of the day's calories (daily target minus the free meal); produce
   still counts. Returns the structured macros + a 2-meal-plus-shake split to render for that day.
   Jayme 2026-10-19. */
function freeMealDay(pfs, sex, shakeGrams, freeMealCal){
  var lo=MACRO_FREEDOM.mealCal[0], hi=MACRO_FREEDOM.mealCal[1];
  var fm=Math.max(lo, Math.min(hi, Math.round(freeMealCal||Math.round((lo+hi)/2))));
  var structCal=Math.max(900, Math.round((+pfs.calories||0)-fm));   // the low end: what's left after the free meal
  var macros=macrosFrom(structCal, +pfs.protein||0, sex);           // full protein floor held; carbs/fat fill the rest
  var split=mealSplit(macros, "2 + shake", shakeGrams);
  return { freeMealCal:[lo,hi], freeMealMid:fm, structured:macros, split:split,
    note:"Free-meal day: your free meal ("+lo+"–"+hi+" cal, composed freely) replaces one meal, so you eat two meals + a protein shake. Those carry your full protein and the low end of your calories; produce still counts." };
}

/* ===== TIME TO GOAL =====
   Jayme's gauge (2026-09-17): maintenance is CURRENT bodyweight x a multiplier set by how much she
   walks (5,000 steps x13 up to 12,000+ x16, the same scale the plan is built on). Her target is her
   goal weight x the phase multiplier, so the deficit is real: Rachel at 182 lb walking 10,000 steps
   maintains near 2,730 and eats 1,950, which is about 1.5 lb a week.
   Maintenance falls as she gets lighter because it is tied to her bodyweight. Calories step down one
   multiplier (one goal weight) every PHASE_WEEKS to the Lean floor at goal weight x 11.
   No week is quoted above 1% of bodyweight, the line past which muscle starts going with the fat. */
/* Dec 20 2026 (Jayme ruling 5): the speed limit is 1% of CURRENT bodyweight a week. The flat 1.5 lb
   ceiling is RETIRED -- it clamped a 240 lb member to 1.5 when 2.4 is allowed. maxLb is a large finite
   number, NOT Infinity: JSON.stringify turns Infinity into null and Math.min(x,null) is 0. */
var GOAL_PACE={maxPct:0.01, maxLb:99};
var PHASE_WEEKS=16;
var STEP_LEVELS=[{steps:5000, label:'5,000 steps'}, {steps:7500, label:'7,500 steps'},
                 {steps:10000, label:'10,000 steps'}, {steps:12000, label:'12,000 steps'}];
var ACTIVITY_STEPS={'Sedentary':5000, 'Lightly active':7500, 'Active':10000, 'Very active':12000};
var PACE_STEP_BASE=5000;                     // the maintenance multiplier already covers about 5,000 steps of daily life
function stepBurn(weight, steps){ return Math.round(0.25*(+weight)*Math.max(0,(+steps||0)-PACE_STEP_BASE)/1000); }
function stepLevel(steps){
  var want=+steps||7500, hit=STEP_LEVELS[0];
  STEP_LEVELS.forEach(function(L){ if(want>=L.steps) hit=L; });
  return hit;
}
function paceRun(weight, goal, calories, mult, steps){
  var x=+weight, g=+goal, c=+calories, n=0, first=0, last=0;
  while(x>g+0.01 && n<260){
    var burn=g*15 + 0.25*x*Math.max(0,steps-PACE_STEP_BASE)/1000;          // upper limit (ideal x15) plus what extra steps add
    var lb=Math.min(Math.max(0, burn-c)*7/3500, x*GOAL_PACE.maxPct, GOAL_PACE.maxLb);
    if(lb<=0.02) break;
    if(!n) first=lb;
    last=lb; x-=lb; n++;
    if(n%PHASE_WEEKS===0) c=Math.max(g*11, c-g);
  }
  return {weeks:(x<=g+0.01 ? n : null), first:Math.round(first*10)/10, last:Math.round(last*10)/10};
}
function goalTimeline(weight, goalweight, phase, opts){
  opts=opts||{};
  var w=+weight, g=+goalweight; if(!(w>0 && g>0)) return null;
  var ph=String(phase||'Lean');
  var out={start:Math.round(w), goal:Math.round(g), change:Math.round(Math.abs(w-g)), phase:ph};
  var cal=+opts.calories||0;
  if(ph!=='Lean' || w<=g || !cal){ out.weeks=null; return out; }
  var mult=15, steps=+opts.steps || ACTIVITY_STEPS[opts.activity] || 7500, L=stepLevel(steps);
  var run=paceRun(w, g, cal, mult, L.steps);
  out.multiplier=15; out.upper=Math.round(g*15);
  out.maintenance=out.upper; out.calories=cal; out.deficit=Math.round(g*15-cal);
  out.steps=L.steps; out.stepLabel=L.label; out.stepCalories=stepBurn(w, L.steps);
  out.weeks=run.weeks; out.paceNow=run.first; out.paceLater=run.last;
  out.bySteps=STEP_LEVELS.map(function(x){
    var r=paceRun(w, g, cal, mult, x.steps);
    return {steps:x.steps, label:x.label, gap:Math.round(g*15-cal)+stepBurn(w, x.steps), extra:stepBurn(w, x.steps), pace:r.first, weeks:r.weeks, mine:x.steps===L.steps};
  });
  out.lifting={fatShare:92, withoutShare:74};
  return out;
}

/* ===== CRONOMETER =====
   Cronometer imports a recipe from a pasted ingredient list. These lines are plain text, one food per
   line, decimal amounts (no ½ characters, which importers can misread). mealLink() opens a small page
   (recipe/) with a one-tap Copy button, because a link alone is not allowed to write to the clipboard. */
function cronNum(q){ return String(Math.round(q*100)/100); }
function mealIngredientLines(opt){
  var out=[];
  (opt.parts||[]).forEach(function(pt){
    if(pt.shake){ out.push((pt.grams||30)+' g protein powder'); return; }
    if(pt.veg){ out.push((pt.grams||vegGrams(pt.n, pt.cups))+' g '+pt.n+', raw'); return; }
    if(pt.u==='taste') return;                                      // seasonings: no weight to log
    var cst=partState(pt), n=cst ? stateName(pt.n)+(/ready|drained/.test(cst)?'':', '+cst) : pt.n;
    var u=pt.u||'';
    var fdb=foodByName(pt.n);
    if(fdb && fdb.desc!=null && fdb.gpu){ out.push(Math.round(pt.units*fdb.gpu)+' g '+n); return; }
    if(u==='ea' && pt.gpe){ out.push(Math.round(pt.units*pt.gpe)+' g '+n); return; }
    if(!u){ out.push(cronNum(pt.units)+' '+(/^can /.test(n)? n : n)); return; }
    out.push(cronNum(pt.units)+' '+u+' '+n);
  });
  return out;
}
var MEAL_PAGE='https://dashboard.legacyperformance.co/recipe/';
function mealLink(opt, base){
  var data={n:opt.name||'LP meal', i:mealIngredientLines(opt), m:[Math.round(opt.cal||0), Math.round(opt.protein||0), Math.round(opt.carbs||0), Math.round(opt.fat||0)],
            h:(opt.recipe&&opt.recipe.how)||''};
  var b64=(typeof btoa==='function') ? btoa(unescape(encodeURIComponent(JSON.stringify(data)))) : '';
  return (base||MEAL_PAGE)+'?r='+b64.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function systemLink(inp, base){
  var json=JSON.stringify(inp||{});
  var b64=(typeof btoa==='function') ? btoa(unescape(encodeURIComponent(json))) : '';
  return (base||'system/')+'#d='+encodeURIComponent(b64);
}

/* ===== FREE TOOLS PACK (added 2026-09-22, engine v41) =====
   Small PURE helpers for the free SEO calculators at dashboard/tools/. Nothing above this block was
   changed. LP's own numbers still come from computeTDEE / computePFS / seasonPlan / mealSplit.
   The textbook formulas here (Mifflin-St Jeor, Navy, BMI) are shown only as CONTEXT on those pages,
   never as the plan. Units: pounds and inches in, pounds / kcal / ounces / percent out.
   Returns null on missing or impossible input so a page never prints NaN. */

/* Maintenance range: ideal (goal) weight x 15 up to current weight x 15. Both ends use computeTDEE,
   so the x15 rule lives in one place. */
function maintenanceRange(w){
  w=w||{};
  var low=computeTDEE(w);
  var cw=+w.weight;
  var high=(cw>0) ? computeTDEE({goalweight:cw}) : low;
  if(!(low>0)) return null;
  return {low:Math.min(low,high), high:Math.max(low,high), goalweight:(+w.goalweight>0)?+w.goalweight:estimateGoalWeight(w)};
}

/* Textbook compare line: Mifflin-St Jeor BMR x an activity factor. Context only, not the plan. */
var ACTIVITY_FACTORS={
  sedentary:{f:1.2,   label:'Mostly sitting'},
  light:    {f:1.375, label:'Light exercise 1 to 3 days'},
  moderate: {f:1.55,  label:'Exercise 3 to 5 days'},
  very:     {f:1.725, label:'Hard exercise 6 to 7 days'},
  extra:    {f:1.9,   label:'Physical job or twice a day'}
};
function mifflinBMR(w){
  w=w||{};
  var lb=+w.weight, inch=+w.height, age=+w.age;
  if(!(lb>0)||!(inch>0)||!(age>0)) return null;
  var kg=lb/2.20462, cm=inch*2.54;
  return Math.round(10*kg + 6.25*cm - 5*age + (/^f/i.test(w.sex||'') ? -161 : 5));
}
function textbookTDEE(w, activity){
  var b=mifflinBMR(w); if(b==null) return null;
  var a=ACTIVITY_FACTORS[activity]||ACTIVITY_FACTORS.light;
  return {bmr:b, factor:a.f, tdee:Math.round(b*a.f)};
}

/* BMI = 703 x lb / in^2. Shown as context only. The scale and BMI are tools, not verdicts. */
function bmi(weightLb, heightIn){
  var lb=+weightLb, h=+heightIn;
  if(!(lb>0)||!(h>0)) return null;
  return Math.round(703*lb/(h*h)*10)/10;
}

/* US Navy circumference method (Hodgdon & Beckett, 1984). Inches in, body fat percent out.
   Men: neck, waist (at the navel), height. Women add hip (widest point). */
function navyBodyFat(m){
  m=m||{};
  var h=+m.height, n=+m.neck, wa=+m.waist, hi=+m.hip, f=/^f/i.test(m.sex||'');
  if(!(h>0)||!(n>0)||!(wa>0)) return null;
  var bf;
  if(f){
    if(!(hi>0) || wa+hi-n<=0) return null;
    bf=163.205*Math.log10(wa+hi-n) - 97.684*Math.log10(h) - 78.387;
  } else {
    if(wa-n<=0) return null;
    bf=86.010*Math.log10(wa-n) - 70.041*Math.log10(h) + 36.76;
  }
  if(!isFinite(bf) || bf<2 || bf>60) return null;
  return Math.round(bf*10)/10;
}
/* Reference ranges for context (American Council on Exercise chart), never a verdict. */
function bodyFatRange(pct, sex){
  var t=/^f/i.test(sex||'') ? [[14,'Essential'],[21,'Athletic'],[25,'Fitness'],[32,'Average'],[999,'Above average']]
                            : [[6,'Essential'],[14,'Athletic'],[18,'Fitness'],[25,'Average'],[999,'Above average']];
  var p=+pct; if(!isFinite(p)) return null;
  for(var i=0;i<t.length;i++){ if(p<t[i][0]) return t[i][1]; }
  return t[t.length-1][1];
}

/* Water: half body weight in ounces a day (brand_engine: a floor, not a ceiling). */
var WATER_MORNING_OZ=[16,20];
function waterOz(weightLb){
  var lb=+weightLb;
  if(!(lb>0)) return null;
  var oz=Math.round(lb/2);
  return {oz:oz, cups:Math.round(oz/8*10)/10, liters:Math.round(oz*0.0295735*10)/10,
          bottles16:Math.round(oz/16*10)/10, morning:WATER_MORNING_OZ.slice(), restOfDay:Math.max(0, oz-WATER_MORNING_OZ[0])};
}

/* Weekly hard sets per muscle group. Generic, evidence-based ranges (sets taken within about 1 to 3
   reps of failure): beginner about 10, intermediate 10 to 15, advanced 15 to 20. The big groups get the
   target. Smaller groups that already get indirect work from the big lifts (shoulders, arms, calves,
   core) sit around 60% of it, because a press or a row trains them too.
   A fat-loss (Lean) phase holds volume at the low end: recovery is the budget in a deficit.
   perSession estimates what you actually PROGRAM: big-group sets plus half the small-group sets,
   since compound lifts cover the other half. Over 24 in a session = flag it. */
var SET_RANGES={beginner:[8,12], intermediate:[10,15], advanced:[15,20]};
var SET_GROUPS=[
  {name:'Chest', big:true}, {name:'Back', big:true}, {name:'Quads', big:true}, {name:'Hamstrings and glutes', big:true},
  {name:'Shoulders', big:false}, {name:'Biceps', big:false}, {name:'Triceps', big:false},
  {name:'Calves', big:false}, {name:'Core', big:false}
];
var SPLIT_BY_DAYS={
  2:{name:'Full body, twice a week', days:['Full body A','Full body B'], freq:2},
  3:{name:'Full body, three times a week', days:['Full body A','Full body B','Full body C'], freq:3},
  4:{name:'Upper / lower, twice through', days:['Upper','Lower','Upper','Lower'], freq:2},
  5:{name:'Upper / lower plus a full body day', days:['Upper','Lower','Full body','Upper','Lower'], freq:2},
  6:{name:'Push / pull / legs, twice through', days:['Push','Pull','Legs','Push','Pull','Legs'], freq:2}
};
function weeklySets(experience, days, fatLoss){
  var key=SET_RANGES[experience]?experience:'beginner', r=SET_RANGES[key];
  var d=Math.min(6, Math.max(2, Math.round(+days||3)));
  var lo=r[0], hi=r[1];
  var target=fatLoss ? lo : Math.floor((lo+hi)/2);
  var small=function(x){ return Math.max(4, Math.round(x*0.6)); };
  var groups=SET_GROUPS.map(function(g){
    return {name:g.name, big:g.big, sets:g.big?target:small(target), range:g.big?[lo,hi]:[small(lo),small(hi)]};
  });
  var bigSum=0, smallSum=0;
  groups.forEach(function(g){ if(g.big) bigSum+=g.sets; else smallSum+=g.sets; });
  var programmed=Math.round(bigSum+smallSum/2);
  var perSession=Math.round(programmed/d);
  return {experience:key, days:d, range:[lo,hi], target:target, groups:groups, programmed:programmed,
          perSession:perSession, split:SPLIT_BY_DAYS[d], rir:fatLoss?'2 to 3':'1 to 3', heavySession:perSession>24};
}

/* ═══════════════════════════════════════════════════════════════════════════
   EQUIPMENT — WHAT SHE ACTUALLY COOKS WITH (Jayme 2026-10-29)

   A recipe she cannot physically make is worse than no recipe. "How much time do you have to cook"
   was already asked; what was never asked is what she has to cook WITH. A hotel room, a dorm, a
   kitchen mid-renovation, or a member who simply does not own a blender all broke the same way:
   the plan looked fine and a third of it was unmakeable.

   Requirements are read off the recipe's own method text, which is why this works across the whole
   library without re-tagging 1,467 recipes. A requirement is satisfied by a sensible substitute:
   an air fryer stands in for an oven, the broiler or a pan stands in for a grill, an Instant Pot
   stands in for a slow cooker or a sauté. A blender has no substitute and does not get a fake one.

   An EMPTY or ABSENT list means no restriction. Nothing changes for an existing member.
   ═══════════════════════════════════════════════════════════════════════════ */
var APPLIANCES=[
  {k:'stovetop',   label:'Stovetop'},
  {k:'oven',       label:'Oven'},
  {k:'microwave',  label:'Microwave'},
  {k:'airfryer',   label:'Air fryer'},
  {k:'slowcooker', label:'Slow cooker'},
  {k:'blender',    label:'Blender or food processor'},
  {k:'grill',      label:'Grill or griddle'},
  {k:'instantpot', label:'Instant Pot or pressure cooker'}
];
/* What the method text has to say for a recipe to need each appliance. */
var EQUIP_RX={
  oven:       /\boven\b|\bbake[ds]?\b|\bbaking\b|baking sheet|baking dish|\broast(ed|ing)?\b|\bbroil/i,
  stovetop:   /\bskillet\b|\bsaucepan\b|\bsauce pan\b|\bfrying pan\b|\bnon-?stick pan\b|\bstock ?pot\b|\blarge pot\b|\bmedium pot\b|\bsaut[eé]|\bsimmer|\bboil|\bsear\b|\bpan-?fry|\bstove/i,
  microwave:  /\bmicrowave/i,
  blender:    /\bblender\b|\bblend\b|\bblending\b|food processor|immersion blender|\bpur[eé]e/i,
  slowcooker: /\bslow cooker\b|\bcrock ?-?pot\b/i,
  instantpot: /\binstant ?pot\b|pressure cook/i,
  airfryer:   /\bair ?-?fry/i,
  grill:      /\bgrill\b|\bgrilled\b|\bgriddle\b|\bbarbecue\b/i
};
/* A requirement is met if she owns ANY of these. */
var EQUIP_SUBS={
  oven:       ['oven','airfryer'],
  airfryer:   ['airfryer','oven'],
  grill:      ['grill','stovetop','oven'],
  stovetop:   ['stovetop','instantpot'],
  slowcooker: ['slowcooker','instantpot'],
  instantpot: ['instantpot','stovetop'],
  microwave:  ['microwave'],
  blender:    ['blender']
};
/* The appliances this recipe needs, cached on the row. A no-cook recipe needs nothing. */
function recipeEquip(r){
  if(!r) return [];
  if(r._eq) return r._eq;
  var need=[];
  if(!r.nocook){
    var txt=String(r.how||'');
    for(var k in EQUIP_RX){ if(EQUIP_RX[k].test(txt)) need.push(k); }
    /* A recipe that clearly cooks but names no vessel still needs a stovetop. */
    if(!need.length && /\bcook|\bheat\b|\bwarm\b/i.test(txt)) need.push('stovetop');
  }
  r._eq=need;
  return need;
}
function equipOk(r, have){
  var h=(have&&have.length)?have:null;
  if(!h) return true;                                       // nothing declared -> no restriction
  var need=recipeEquip(r);
  for(var i=0;i<need.length;i++){
    var subs=EQUIP_SUBS[need[i]]||[need[i]];
    var met=false;
    for(var j=0;j<subs.length;j++){ if(h.indexOf(subs[j])>=0){ met=true; break; } }
    if(!met) return false;
  }
  return true;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ALLERGENS THE TAG SYSTEM NEVER COVERED (Jayme 2026-10-29)

   The intake offers nineteen allergy pills. The recipe tag system covers eight of them (dairy,
   egg, fish, shellfish, tree nut, peanut, gluten, soy). Everything else she checked was removed
   from her FOOD_DB food lists and then walked straight back in through a recipe, because recipes
   were only ever filtered on those eight tags.

   Coconut was the one Jayme named. It is the same silent failure for all eleven, so they are all
   matched here on ingredient wording, the same way the restaurant builder matches allergens on
   dish wording. Honest limits: this reads names, so an allergen hidden inside a compound
   ingredient can still slip. The severe-allergy free-text field stays the real backstop.
   ═══════════════════════════════════════════════════════════════════════════ */
var ING_ALLERGEN_RX={
  coconut:    /\bcoconuts?\b|\bcoco ?nut\b/i,
  mollusk:    /\b(clams?|mussels?|oysters?|scallops?|squid|calamari|octopus|snails?|escargot)\b/i,
  nightshade: /\b(tomato(es)?|tomatillos?|potato(es)?|eggplants?|aubergine|bell peppers?|peppers?|paprika|cayenne|chil(i|e|li)(es|s)?|jalape|poblano|serrano|habanero|chipotle|salsa|marinara|ketchup|goji)\b/i,
  allium:     /\b(onions?|shallots?|scallions?|garlic|leeks?|chives?|green onions?)\b/i,
  sulfite:    /\b(wine|dried apricots?|raisins?|dried fruit|molasses|balsamic|sauerkraut|pickled)\b/i,
  mustard:    /\bmustard\b|\bdijon\b/i,
  celery:     /\bcelery\b|\bceleriac\b/i,
  lupin:      /\blupin(e)?\b/i,
  histamine:  /\b(aged cheese|parmesan|blue cheese|sauerkraut|kimchi|kombucha|vinegar|balsamic|wine|cured|salami|pepperoni|prosciutto|smoked|canned (tuna|sardines|anchov)|anchov|spinach|eggplant|avocado)\b/i,
  corn:       /\b(corn|cornmeal|corn ?starch|polenta|grits|hominy|masa|tortilla chips?|corn tortillas?|popcorn|corn syrup)\b/i,
  sesame:     /\b(sesame|tahini|hummus|za'?atar|halva)\b/i
};
ING_ALLERGEN_RX['wheat']=undefined; delete ING_ALLERGEN_RX['wheat'];   // gluten already has a tag
/* True when a recipe's ingredients are clear of the allergens the tag system does not cover.
   Seasonings (section 'ps') are checked too: paprika matters to a nightshade allergy. */
function ingAllergensOk(r, allergies){
  var al=allergies||[]; if(!al.length) return true;
  var rxs=[];
  for(var i=0;i<al.length;i++){
    var key=String(al[i]||'').toLowerCase().replace(/\s*(free|intolerant|allergy)\s*$/,'').trim();
    if(ING_ALLERGEN_RX[key]) rxs.push(ING_ALLERGEN_RX[key]);
  }
  if(!rxs.length) return true;
  var hay=String(r.name||'')+' '+(r.ing||[]).map(function(g){ return g[2]; }).join(' ');
  for(var j=0;j<rxs.length;j++){ if(rxs[j].test(hay)) return false; }
  return true;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ABUNDANCE — THE TIER LADDER, SAID OUT LOUD (Jayme 2026-10-29)

   The engine has always built on tier 1, which IS "most food for the calories". It was a rule
   inside the code and a badge on a card, never a choice the member could see or make. Now it is
   a switch with two honest settings and no hidden default:

     ABUNDANCE (the default)  tier 1 leads. Leaner, higher-volume foods, so the portions are big.
                              You eat more food for the same number.
     RICHER                   all three tiers compete equally. Butter, cheese, granola, fattier
                              cuts. The food is richer and the portions get smaller for it.

   Neither one is better and neither one changes the calories. It is the same number spent two
   different ways, and that trade is exactly what the free Power Food List teaches.
   ═══════════════════════════════════════════════════════════════════════════ */
var ABUNDANCE={
  abundance:{label:'Most food for the calories', sub:'Leaner foods, bigger portions. The default.', tier:null},
  rich:     {label:'Richer foods, smaller portions', sub:'All three tiers compete. Less food on the plate for the same number.', tier:3}
};
function abundanceMode(sel){
  var v=String((sel||{}).abundance||'').toLowerCase();
  return (v==='rich'||v==='richer'||v==='rich foods') ? 'rich' : 'abundance';
}
function abundanceTier(sel){ return ABUNDANCE[abundanceMode(sel)].tier; }

/* ═══════════════════════════════════════════════════════════════════════════
   FLEX CALORIES — FREE MEALS (simple) or CALORIE BANKING (advanced)
   (Jayme 2026-10-29)

   Two ways to hold room for the food that is not on the plan. Same idea, different unit.

   FREE MEALS is the simple one and stays the default. The unit is the MEAL. Two are built into the
   Lean number; each extra one costs 100 calories a day that week. Nothing to calculate.

   CALORIE BANKING is the advanced one. The unit is the WEEK. She shaves a set number of calories
   off a set number of ordinary days and spends the total on one planned day or one planned meal.
   Same weekly total either way, which is the only number that has to be true.

   Banking asks for more than free meals do: she has to decide it in advance, and she has to
   actually hold the shaved days. That is why it is the advanced option and not the default. Done
   right it is more flexible than a free meal, because a bank can cover a whole day.

   PROTEIN NEVER MOVES, on any day, in either mode. The bank is built out of carbs and fat only.
   THE FLOOR STILL HOLDS: no shaved day may fall under 1,200 calories for a woman or 1,500 for a
   man. If the bank she asked for would break the floor, the shave comes down until it does not.
   ═══════════════════════════════════════════════════════════════════════════ */
var BANKING={
  shave:[50,100,150,200],        // calories a day she may hold back
  shaveDefault:100,
  daysMin:2, daysMax:6, daysDefault:4,
  spend:['day','meal'],          // what the bank is for
  floorF:1200, floorM:1500       // Maintenance First floors, unchanged
};
function bankFloor(sex){ return /^m/i.test(String(sex||'')) ? BANKING.floorM : BANKING.floorF; }
/* The banked week. Returns the shaved ordinary day, the big day, and the rules. */
function bankingPlan(pfs, opts, sex){
  opts=opts||{};
  var base=Math.round(+pfs.calories||0), pro=Math.round(+pfs.protein||0);
  var days=Math.max(BANKING.daysMin, Math.min(BANKING.daysMax, Math.round(+opts.days||BANKING.daysDefault)));
  var want=Math.max(0, Math.round(+opts.shave||BANKING.shaveDefault));
  var floor=bankFloor(sex);
  /* Hold the floor: shave only as far as the floor allows, then say so. */
  var room=Math.max(0, base-floor);
  var shave=Math.min(want, room);
  var clipped=shave<want;
  var bank=shave*days;
  var low=macrosFrom(base-shave, pro, sex);
  var big=macrosFrom(base+bank, pro, sex);
  var normal=macrosFrom(base, pro, sex);
  return {mode:'banking', base:base, shave:shave, days:days, bank:bank, clipped:clipped,
          wanted:want, floor:floor, spend:(opts.spend==='meal'?'meal':'day'),
          low:low, big:big, normal:normal,
          normalDays:Math.max(0, 7-days-1), bigDays:1,
          weekly:base*7,
          rules:['The week is the unit, not the day. Your weekly total does not change.',
                 'Protein holds every day. The bank is built out of carbs and fat only.',
                 'Decide it on Sunday. A bank you work out afterwards is just a deficit you are calling a plan.',
                 'A banked day is still a tracked day. '+(opts.spend==='meal'?'The meal gets logged.':'The big day gets logged.'),
                 'Spend what you banked, not what you hoped you banked. If you overspend, pay it back inside the same week, never the next one.',
                 'No day goes under '+floor+' calories, whatever the bank says.']};
}
/* One call for either mode, so callers do not branch on it. */
function flexPlan(pfs, sel, sex){
  sel=sel||{};
  var mode=String(sel.flexMode||'').toLowerCase();
  if(mode==='banking' || mode==='bank') return bankingPlan(pfs, sel.banking||{}, sex);
  var fm=+sel.freeMeals||0;
  if(!fm) return null;
  var f=freedomPlan(pfs, fm, sex);
  f.mode='meals';
  return f;
}

/* ===== OVERNIGHT OATS: the hydration model (engine v78, Dec 9 2026) =====
   Spec: ~/.claude/skills/overnight-oats-builder/references/ (oats-canon.md, build-spec.md).
   TEXTURE ONLY. The liquid coefficients are fitted to published recipe ratios, not USDA data, and
   they never touch a calorie or a macro. Every macro comes from FOOD_DB (per gram, src intact).
   Water and unsweetened almond milk are treated as free; dairy/oat/coconut milk are food and are
   not offered until FOOD_DB has a liquid category with real USDA rows. */
var OATS_DRY_W = { 'oats':1.0, 'certified gluten-free oats':1.0, 'chia seeds':1.5,
                   'ground flaxseed':0.8, 'whey protein powder':0.7, 'plant protein powder':0.7 };
var OATS_WET_W = { 'nonfat Greek yogurt':0.9, '2% Greek yogurt':0.9, 'low-fat cottage cheese':0.8 };
var OATS_K     = { thick:2.6, standard:3.0, loose:3.4 };
var OATS_FLOOR = 0.6;          /* minimum free liquid per gram of oats, so the bottom gets wet */
var OATS_PUDDING_K = 5.5;      /* blended shape: total wet / dry index. Does NOT use the formula. */
var OATS_SOAK = 'Fridge, 8 hours or overnight. Minimum 4. Eat within 3 to 4 days. Never on the counter overnight.';
var OATS_MIN_G = 30, OATS_MAX_G = 80, OATS_DEFAULT_G = 40;
var OATS_WET_MAX_G = 340;      /* 1.5 cups of yogurt or cottage cheese is the most one jar holds */
var OATS_LIQUIDS = [{k:'water', n:'water', label:'Water'}, {k:'almond', n:'unsweetened almond milk', label:'Unsweetened almond milk'}];
var OATS_SHAPES = {classic:'Classic', creamy:'Creamy', pudding:'Pudding'};
/* Foods that belong in a jar. Filtered through allowsFood() by the caller, never a second allergy list. */
var OATS_JAR_PROTEIN = ['whey protein powder','plant protein powder','nonfat Greek yogurt','2% Greek yogurt','low-fat cottage cheese'];
var OATS_JAR_FAT = ['chia seeds','ground flaxseed','hemp seeds','peanut butter','almond butter'];
var OATS_NOT_FRUIT = ['watermelon','cantaloupe','grapefruit','orange','grapes'];

function oatsFind(name){
  var cats=['protein','carb','fat','fruit'];
  for(var i=0;i<cats.length;i++){ var f=(FOOD_DB[cats[i]]||[]).filter(function(x){ return x.n===name; })[0]; if(f) return f; }
  return null;
}
/* Macros per gram for any FOOD_DB row (rows are normalised to grams at load; whole foods carry gpu). */
function oatsPerGram(f){
  if(!f) return null;
  if(f.u==='g') return {kcal:f.kcal||0, p:f.p||0, c:f.c||0, f:f.f||0};
  var g=f.gpu||GRAMS_PER_UNIT[f.n]||0; if(!g) return null;
  return {kcal:(f.kcal||0)/g, p:(f.p||0)/g, c:(f.c||0)/g, f:(f.f||0)/g};
}
function oatsMacros(parts){
  var m={kcal:0,p:0,c:0,f:0};
  Object.keys(parts||{}).forEach(function(n){
    var pg=oatsPerGram(oatsFind(n==='certified gluten-free oats'?'oats':n)); if(!pg) return;   /* liquids are free */
    var g=+parts[n]||0; m.kcal+=pg.kcal*g; m.p+=pg.p*g; m.c+=pg.c*g; m.f+=pg.f*g;
  });
  return m;
}
/* The jar foods a member can pick, honouring style and allergies. */
function jarFoods(style, allergies){
  function ok(n){ var f=oatsFind(n); return f && allowsFood(f, style, allergies) && oatsPerGram(f); }
  return {
    protein: OATS_JAR_PROTEIN.filter(ok),
    fat:     OATS_JAR_FAT.filter(ok),
    fruit:   (FOOD_DB.fruit||[]).map(function(f){ return f.n; }).filter(function(n){ return OATS_NOT_FRUIT.indexOf(n)<0 && ok(n); })
  };
}
/* Portion a jar to one meal slot's numbers and say how much liquid to add.
   parts: { 'oats':g, 'nonfat Greek yogurt':g, ... } in grams.  shape: classic|creamy|pudding.
   k: thick|standard|loose (ignored for pudding). */
function overnightOats(parts, shape, k){
  parts=parts||{}; shape=OATS_SHAPES[shape]?shape:'classic'; k=OATS_K[k]?k:'standard';
  var notes=[], dry=0, wetW=0, wetRaw=0, oatsG=(+parts['oats']||0)+(+parts['certified gluten-free oats']||0);
  Object.keys(parts).forEach(function(n){
    var g=+parts[n]||0;
    if(OATS_DRY_W[n]) dry+=OATS_DRY_W[n]*g;
    if(OATS_WET_W[n]){ wetW+=OATS_WET_W[n]*g; wetRaw+=g; }
  });
  var liquid, totalWet=null, floored=false;
  if(shape==='pudding'){
    totalWet=OATS_PUDDING_K*dry; liquid=totalWet-wetRaw;
    notes.push('This one is looser on purpose. Blending turns it into a cheesecake texture, not a soupy jar.');
  } else {
    liquid=OATS_K[k]*dry-wetW;
  }
  if(liquid<OATS_FLOOR*oatsG){ liquid=OATS_FLOOR*oatsG; floored=true;
    notes.push('The yogurt covers most of the liquid. Add this splash anyway, or the oats at the bottom stay dry.'); }
  liquid=Math.max(0, Math.round(liquid/5)*5);
  if(!(parts['whey protein powder']||parts['plant protein powder'])) notes.push('No powder in this jar, so nothing to whisk first.');
  if(parts['certified gluten-free oats']) notes.push('Certified gluten-free rolled oats. Same numbers, same ratio.');
  return {dryIndex:Math.round(dry), liquid:liquid, liquidFloored:floored, totalWet:totalWet!=null?Math.round(totalWet):null,
          macros:oatsMacros(parts), shape:shape, k:k, notes:notes};
}
/* Build a whole jar against a slot target. Allocation order (build-spec §1): oats anchor it,
   protein fills the slot's protein (wet first, powder for the gap), fat from the seed or nut butter,
   fruit takes whatever carbs are left, liquid last. caps = grams the member typed. */
function portionJar(target, picks, opts){
  opts=opts||{}; picks=picks||{}; target=target||{};
  var caps=opts.caps||{}, out=[], notes=[], gf=!!opts.glutenFree, oatName=gf?'certified gluten-free oats':'oats';
  var OAT=oatsPerGram(oatsFind('oats'));
  var tooSmall=(target.carbs||0) < OATS_MIN_G*OAT.c - 0.5;
  /* default: about half the slot's carbs come from the oats (40 g for a typical breakfast), so big meals get a real jar */
  /* No fruit picked (fruit is optional, Jayme Dec 9): the oats carry the meal's carbs on their own. */
  var oatShare=((picks.fruit||[]).length ? 0.5 : 0.9);
  var oats=caps.oats!=null?+caps.oats:Math.round(Math.max(OATS_MIN_G, Math.min(OATS_MAX_G, (target.carbs||0)*oatShare/OAT.c))/5)*5;
  if(oats<OATS_MIN_G||oats>OATS_MAX_G){ notes.push('Oats stay between '+OATS_MIN_G+' g and '+OATS_MAX_G+' g. Under that it is not overnight oats.'); }
  oats=Math.round(Math.max(OATS_MIN_G, Math.min(OATS_MAX_G, oats)));
  out.push({n:oatName, g:oats, cat:'oats', fixed:caps.oats!=null});
  var have={p:oats*OAT.p, c:oats*OAT.c, f:oats*OAT.f};
  function add(n,g,cat,fixed){ var pg=oatsPerGram(oatsFind(n)); out.push({n:n,g:g,cat:cat,fixed:fixed}); have.p+=pg.p*g; have.c+=pg.c*g; have.f+=pg.f*g; }
  function split(list, need, macro, maxOf, minOf, round){
    var fixedL=list.filter(function(n){ return caps[n]!=null; }), open=list.filter(function(n){ return caps[n]==null; });
    var res={};
    fixedL.forEach(function(n){ res[n]={g:Math.max(0,+caps[n]), fixed:true}; need-=oatsPerGram(oatsFind(n))[macro]*res[n].g; });
    open.forEach(function(n){
      var pg=oatsPerGram(oatsFind(n)), g=pg[macro]>0 ? Math.max(0,need/open.length)/pg[macro] : 0;
      g=Math.max(minOf(n), Math.min(maxOf(n), g)); res[n]={g:round(g), fixed:false};
    });
    return res;
  }
  var r5=function(x){ return Math.round(x/5)*5; }, r1=function(x){ return Math.round(x); };
  /* protein: wet first, powder for the gap */
  var prot=picks.protein||[], wet=prot.filter(function(n){ return OATS_WET_W[n]; }), pow=prot.filter(function(n){ return !OATS_WET_W[n]; });
  var pNeed=Math.max(0,(target.protein||0)-have.p-2);              /* ~2 g comes from the seed and fruit */
  var wetShare=pow.length ? Math.min(pNeed, 170*0.11*wet.length) : pNeed;   /* with a powder, wet tops out near ¾ cup each */
  var W=split(wet, wetShare, 'p', function(){ return OATS_WET_MAX_G/Math.max(1,wet.length); }, function(){ return 0; }, r5);
  wet.forEach(function(n){ add(n, W[n].g, 'protein', W[n].fixed); });
  var Pw=split(pow, Math.max(0,(target.protein||0)-have.p-2), 'p', function(n){ return (oatsFind(n).max||60); }, function(){ return 0; }, r1);
  pow.forEach(function(n){ add(n, Pw[n].g, 'protein', Pw[n].fixed); });
  /* fat: the seed or nut butter, never under half a tablespoon */
  var fat=picks.fat||[];
  var Fa=split(fat, Math.max(0,(target.fat||0)-have.f), 'f', function(n){ return oatsFind(n).max||36; }, function(n){ return Math.round((GRAMS_PER_UNIT[n]||12)/2); }, r1);
  fat.forEach(function(n){ add(n, Fa[n].g, 'fat', Fa[n].fixed); });
  /* fruit: whatever carbs are left */
  var fr=picks.fruit||[];
  var cLeft=(target.carbs||0)-have.c;
  var Fr=split(fr, Math.max(0,cLeft), 'c', function(n){ var f=oatsFind(n); return f.u==='g'?(f.max||300):(f.gpu||120)*(f.max||2); }, function(){ return 0; }, r5);
  fr.forEach(function(n){ add(n, Fr[n].g, 'fruit', Fr[n].fixed); });
  if(!fr.length && cLeft>10) notes.push('No fruit in this jar, so it runs about '+Math.round(cLeft)+' g carbs under this meal. Add a fruit, or keep it lighter.');
  if(fr.length && cLeft<5) notes.push('Your oats already cover this meal\'s carbs. Skip the fruit, or take a few grams of oats out to make room.');
  /* second pass: the seed and fruit carry protein too, so trim an open powder if the jar runs over */
  var over=have.p-(target.protein||0);
  var trim=pow.filter(function(n){ return caps[n]==null; })[0];
  if(over>2 && trim){
    var tg=out.filter(function(x){ return x.n===trim; })[0], tp=oatsPerGram(oatsFind(trim));
    var cut=Math.min(tg.g, Math.round(over/tp.p)); tg.g-=cut; have.p-=tp.p*cut; have.c-=tp.c*cut; have.f-=tp.f*cut;
  }
  var pShort=(target.protein||0)-have.p;
  var parts={}; out.forEach(function(x){ parts[x.n]=(parts[x.n]||0)+x.g; });
  var jar=overnightOats(parts, opts.shape, opts.k);
  if(pShort>3) notes.push('About '+Math.round(pShort)+' g protein short. Add a powder or more yogurt.');
  jar.items=out; jar.notes=notes.concat(jar.notes); jar.tooSmall=tooSmall; jar.proteinShort=pShort>3?Math.round(pShort):0;
  return jar;
}
