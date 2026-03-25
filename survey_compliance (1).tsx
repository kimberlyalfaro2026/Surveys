import { useState, useEffect, useRef } from "react";
import Papa from "papaparse";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";

const P = "#FF4040";
const S = "#AB5EF7";
const AREA_COLORS = [P, S, "#FF8C42", "#4ECDC4", "#45B7D1", "#96CEB4", "#F7DC6F", "#BB8FCE", "#85C1E9", "#F48FB1", "#A5D6A7", "#DDA0DD"];
const SV_COLORS = ["#45B7D1","#4ECDC4","#96CEB4","#F7DC6F","#BB8FCE"];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

function nrmEmail(s) { return (s||"").toLowerCase().trim(); }
function nrm(s) {
  return (s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .toLowerCase().trim().replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ");
}

const CEO_NAMES_NRM = new Set([
  "jose luis giammattei larios","juan carlos garcia alfaor","jaime roberto garciasa alas",
  "katina kenyon","juan jose perez sanchez","scott kenyon","daniela beatriz barrientos treminio",
  "jose miguel arevalo rengifo","karla maria rivas de reyes","kevin ernesto platero medrano",
  "rosario elizabeth zavaleta de monterrosa","daniela bonet","jorge enrique ortiz ossa"
]);
const EXCLUDED_EMAILS = new Set(["kmaradiaga@applaudostudios.com","kguerra@applaudostudios.com"]);
const EXCLUDED_NAMES_NRM = new Set(["katherine irene maradiaga morales","kristia ines guerra rodriguez"]);
const GROUPS = [
  { name:"IT", exact:["it","informatica"], contains:["cybersecurity","data warehouse","it engineering","it operations","information security","informatica"] },
  { name:"Operations", exact:["operations","technology","tecnologia","product management"], contains:["operations center","center of excellence","product management","technology","tecnologia"] },
  { name:"Finances", exact:["external","finance","finances","fin control","fpa","fp a","finanzas","administrative and facilities support","administrative and facilities"], contains:["financial planning","financial control","fin control","fp&a","fp a","finance","external","administrative and facilities","facilities support"] },
  { name:"Talent Fulfillment", exact:["fulfillment","rsmt","wfm"], contains:["talent acquisition","workforce management","fulfillment","rsmt","wfm"] },
  { name:"People Experience", exact:["px","orgculture","peopleexp","totalrewards","talentdev"], contains:["people experience","people exp","org culture","orgculture","organizational culture","total rewards","totalrewards","talent dev","talentdev","talent development","people x"] }
];

function getArea(p) {
  const name = nrm(p.fullName);
  if (CEO_NAMES_NRM.has(name)) return "CEO Office";
  if (EXCLUDED_NAMES_NRM.has(name) || EXCLUDED_EMAILS.has(nrmEmail(p.email))) return null;
  const d = nrm(p.department);
  if (!d) return "Unknown";
  if (d.includes("housekeeper")||d.includes("housekeeping")) return null;
  if (d==="security"||(d.includes("security")&&!d.includes("information security")&&!d.includes("cybersecurity"))) return null;
  for (const g of GROUPS) {
    if (g.exact.some(k=>d===nrm(k))) return g.name;
    if (g.contains.some(k=>d.includes(nrm(k)))) return g.name;
  }
  return (p.department||"Unknown").trim();
}

function findCol(fields, terms) {
  const fl = fields.map(x=>(x||"").toLowerCase().trim());
  for (const t of terms) { const i=fl.findIndex(x=>x.includes(t)); if(i>=0) return fields[i]; }
  return null;
}

function parseMasterCSV(txt) {
  const {data,meta:{fields=[]}} = Papa.parse(txt.trim(),{header:true,skipEmptyLines:true});
  const nc=findCol(fields,["full name","fullname","name","nombre"]);
  const dc=findCol(fields,["department","dept","area"]);
  const ec=findCol(fields,["email","correo","mail"]);
  const ic=findCol(fields,["id","employee"]);
  return data.map(r=>({fullName:(r[nc]||"").trim(),department:(r[dc]||"").trim(),email:nrmEmail(r[ec]||""),id:(r[ic]||"").trim()})).filter(r=>r.fullName||r.email);
}

function parseSurveyCSV(txt) {
  const {data,meta:{fields=[]}} = Papa.parse(txt.trim(),{header:true,skipEmptyLines:true});
  const ec=findCol(fields,["email","correo","mail"]);
  const nc=findCol(fields,["full name","fullname","name","nombre"]);
  return data.map(r=>({email:nrmEmail(r[ec]||""),name:(r[nc]||"").trim()})).filter(r=>r.email);
}

function computeStats(master, respondents, emailMappings, inactiveEmails) {
  const mappings = emailMappings||{};
  const inactive = inactiveEmails||new Set();
  const resolvedEmails = new Set((respondents||[]).map(r=>mappings[r.email]||r.email));
  const masterEmails = new Set(master.map(p=>nrmEmail(p.email)));
  const unregistered = (respondents||[]).filter(r=>{
    const resolved = mappings[r.email]||r.email;
    return !masterEmails.has(resolved)&&!inactive.has(r.email);
  });
  const areas = {};
  for (const p of master) {
    const a = getArea(p); if(!a) continue;
    if(!areas[a]) areas[a]={total:0,responded:0,pending:[],all:[]};
    areas[a].total++;
    const responded = resolvedEmails.has(p.email);
    areas[a].all.push({name:p.fullName,email:p.email,department:p.department,responded});
    if(responded) areas[a].responded++;
    else areas[a].pending.push(p.fullName);
  }
  const areaData = Object.entries(areas).map(([name,d])=>({
    name,total:d.total,responded:d.responded,pending:d.pending,all:d.all,
    compliance:d.total>0?Math.round(d.responded/d.total*100):0
  })).sort((a,b)=>b.compliance-a.compliance);
  const tot = areaData.reduce((s,a)=>s+a.total,0);
  const resp = areaData.reduce((s,a)=>s+a.responded,0);
  return {areaData,unregistered,totalEmployees:tot,totalResponded:resp,overallCompliance:tot>0?Math.round(resp/tot*100):0};
}

function computeGeneralStats(monthList) {
  const monthStats = monthList.map(mo=>{
    const master=mo.master||[];
    if(!master.length) return null;
    const all=[]; const seen=new Set();
    for(const sv of Object.values(mo.surveys||{})) for(const r of(sv.respondents||[])) if(!seen.has(r.email)){seen.add(r.email);all.push(r);}
    if(!all.length) return null;
    const stats=computeStats(master,all,mo.emailMappings||{},new Set(mo.inactiveEmails||[]));
    return {label:mo.label,overallCompliance:stats.overallCompliance,areaData:stats.areaData};
  }).filter(Boolean);
  if(!monthStats.length) return null;
  const areaTotals={};
  for(const ms of monthStats) for(const area of ms.areaData){
    if(!areaTotals[area.name]) areaTotals[area.name]={sum:0,count:0};
    areaTotals[area.name].sum+=area.compliance; areaTotals[area.name].count+=1;
  }
  const areaData=Object.entries(areaTotals).map(([name,{sum,count}])=>({name,compliance:Math.round(sum/count)})).sort((a,b)=>b.compliance-a.compliance);
  const overallAvg=Math.round(monthStats.reduce((s,m)=>s+m.overallCompliance,0)/monthStats.length);
  return {monthStats,areaData,overallAvg};
}

const card={background:"white",borderRadius:16,padding:"20px 24px",boxShadow:"0 1px 6px rgba(0,0,0,0.06)",border:"1px solid #f0f0f0"};
const mkBtn=(bg,co,border)=>({background:bg,color:co,border:border||"none",borderRadius:8,padding:"9px 18px",cursor:"pointer",fontFamily:"Arial, sans-serif",fontSize:13,fontWeight:600,display:"inline-flex",alignItems:"center",gap:6,whiteSpace:"nowrap"});

function Badge({pct}){
  const bg=pct>=80?"#e8f5e9":pct>=50?"#fff3e0":"#fce4ec";
  const co=pct>=80?"#2e7d32":pct>=50?"#e65100":"#c62828";
  return <span style={{background:bg,color:co,padding:"3px 10px",borderRadius:20,fontWeight:700,fontSize:12}}>{pct}%</span>;
}

function EmployeeSearch({master,value,onChange,placeholder}){
  const [query,setQuery]=useState("");
  const [open,setOpen]=useState(false);
  const ref=useRef();
  const selected=master.find(p=>p.email===value);
  const filtered=query.length>1?master.filter(p=>nrm(p.fullName).includes(nrm(query))||p.email.includes(query.toLowerCase())).slice(0,8):[];
  useEffect(()=>{
    function h(e){if(ref.current&&!ref.current.contains(e.target))setOpen(false);}
    document.addEventListener("mousedown",h); return()=>document.removeEventListener("mousedown",h);
  },[]);
  return (
    <div ref={ref} style={{position:"relative",flex:1}}>
      {selected?(
        <div style={{display:"flex",alignItems:"center",gap:8,padding:"5px 10px",borderRadius:6,border:"1.5px solid "+S,background:S+"08"}}>
          <span style={{fontSize:12,color:"#333",flex:1}}>{selected.fullName} <span style={{color:"#aaa"}}>({selected.email})</span></span>
          <button onClick={()=>{onChange(null);setQuery("");}} style={{background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:13,padding:0}}>✕</button>
        </div>
      ):(
        <input value={query} onChange={e=>{setQuery(e.target.value);setOpen(true);}} onFocus={()=>setOpen(true)}
          placeholder={placeholder||"Search employee..."}
          style={{width:"100%",padding:"5px 10px",borderRadius:6,border:"1.5px solid #e5e5e5",fontFamily:"Arial, sans-serif",fontSize:12,boxSizing:"border-box"}}/>
      )}
      {open&&filtered.length>0&&!selected&&(
        <div style={{position:"absolute",top:"100%",left:0,right:0,background:"white",border:"1px solid #e5e5e5",borderRadius:8,boxShadow:"0 4px 16px rgba(0,0,0,0.1)",zIndex:200,maxHeight:220,overflowY:"auto"}}>
          {filtered.map((p,i)=>(
            <div key={i} onClick={()=>{onChange(p.email);setQuery("");setOpen(false);}}
              style={{padding:"8px 12px",cursor:"pointer",borderBottom:"1px solid #f5f5f5",fontSize:12}}
              onMouseEnter={e=>e.currentTarget.style.background="#fafafa"}
              onMouseLeave={e=>e.currentTarget.style.background="white"}>
              <div style={{fontWeight:600,color:"#333"}}>{p.fullName}</div>
              <div style={{color:"#aaa",fontSize:11}}>{p.email} · {p.department}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PeoplePanel({svArea,svName,color,onClose}){
  const responded=svArea.all.filter(e=>e.responded).sort((a,b)=>a.name.localeCompare(b.name));
  const pending=svArea.all.filter(e=>!e.responded).sort((a,b)=>a.name.localeCompare(b.name));
  return (
    <tr>
      <td colSpan={99} style={{padding:"0 16px 16px 32px",background:"#FAFAFA",borderBottom:"1px solid #f0f0f0"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,margin:"12px 0 10px"}}>
          <span style={{width:10,height:10,borderRadius:2,background:color,display:"inline-block"}}/>
          <span style={{fontSize:12,fontWeight:700,color:"#555"}}>{svName}</span>
          <button onClick={onClose} style={{marginLeft:"auto",background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:13}}>✕</button>
        </div>
        <div style={{display:"flex",gap:24,flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:180}}>
            <div style={{fontSize:11,color:"#2e7d32",fontWeight:700,textTransform:"uppercase",letterSpacing:0.4,marginBottom:6}}>Responded ({responded.length})</div>
            {responded.length===0&&<div style={{fontSize:12,color:"#ccc"}}>None yet</div>}
            {responded.map((emp,k)=>(
              <div key={k} style={{fontSize:12,color:"#444",padding:"4px 0",borderBottom:"1px solid #f5f5f5"}}>
                {emp.name} <span style={{color:"#bbb",fontSize:11}}>· {emp.department}</span>
              </div>
            ))}
          </div>
          <div style={{flex:1,minWidth:180}}>
            <div style={{fontSize:11,color:"#e65100",fontWeight:700,textTransform:"uppercase",letterSpacing:0.4,marginBottom:6}}>Pending ({pending.length})</div>
            {pending.length===0&&<div style={{fontSize:12,color:"#2e7d32"}}>All done ✓</div>}
            {pending.map((emp,k)=>(
              <div key={k} style={{fontSize:12,color:"#444",padding:"4px 0",borderBottom:"1px solid #f5f5f5"}}>
                {emp.name} <span style={{color:"#bbb",fontSize:11}}>· {emp.department}</span>
              </div>
            ))}
          </div>
        </div>
      </td>
    </tr>
  );
}

function MonthDetail({mo,months,saveMonths,masterRef,surveyRef,setUploadTarget}){
  const [expandedCell,setExpandedCell]=useState(null);
  const [showSurveyForm,setShowSurveyForm]=useState(false);
  const [newSurveyName,setNewSurveyName]=useState("");
  const [editingSurveyId,setEditingSurveyId]=useState(null);
  const [editingSurveyName,setEditingSurveyName]=useState("");
  const [pendingInactive,setPendingInactive]=useState(null);

  const master=mo.master||[];
  const surveys=Object.values(mo.surveys||{});
  const emailMappings=mo.emailMappings||{};
  const inactiveEmails=new Set(mo.inactiveEmails||[]);

  function updateMo(patch){saveMonths({...months,[mo.id]:{...months[mo.id],...patch}});}

  function addSurvey(){
    if(!newSurveyName.trim()) return;
    const sId=Date.now().toString();
    updateMo({surveys:{...mo.surveys,[sId]:{id:sId,name:newSurveyName.trim(),respondents:[],meta:null}}});
    setNewSurveyName(""); setShowSurveyForm(false);
  }

  function renameSurvey(sId,name){
    if(!name.trim()) return;
    updateMo({surveys:{...mo.surveys,[sId]:{...mo.surveys[sId],name:name.trim()}}});
    setEditingSurveyId(null); setEditingSurveyName("");
  }

  function deleteSurveyItem(sId){
    const{[sId]:_,...rest}=mo.surveys; updateMo({surveys:rest});
  }

  function setEmailMapping(unregEmail,masterEmail){
    const m={...emailMappings,[unregEmail]:masterEmail};
    if(!masterEmail) delete m[unregEmail];
    updateMo({emailMappings:m});
  }

  function confirmInactive(email){
    const curr=mo.inactiveEmails||[];
    if(!curr.includes(email)) updateMo({inactiveEmails:[...curr,email]});
    setPendingInactive(null);
  }

  const combinedStats=(()=>{
    if(!master.length||!surveys.length) return null;
    const all=[]; const seen=new Set();
    for(const sv of surveys) for(const r of(sv.respondents||[])) if(!seen.has(r.email)){seen.add(r.email);all.push(r);}
    if(!all.length) return null;
    return computeStats(master,all,emailMappings,inactiveEmails);
  })();

  const svStats=combinedStats?surveys.map(sv=>{
    if(!sv.respondents?.length) return null;
    return {id:sv.id,name:sv.name,stats:computeStats(master,sv.respondents,emailMappings,inactiveEmails)};
  }).filter(Boolean):[];

  const chartData=combinedStats?combinedStats.areaData.map(row=>{
    const entry={name:row.name};
    let sum=0,count=0;
    svStats.forEach(ss=>{
      const a=ss.stats.areaData.find(a=>a.name===row.name);
      const val=a?a.compliance:null;
      entry[ss.name]=val;
      if(val!==null){sum+=val;count++;}
    });
    entry["Average"]=count>0?Math.round(sum/count):null;
    return entry;
  }):[];

  const svCompliances=surveys.map(sv=>{
    if(!sv.respondents?.length||!master.length) return {sv,pct:null};
    return {sv,pct:computeStats(master,sv.respondents,emailMappings,inactiveEmails).overallCompliance};
  });
  const validPcts=svCompliances.filter(x=>x.pct!==null).map(x=>x.pct);
  const monthAvgPct=validPcts.length?Math.round(validPcts.reduce((a,b)=>a+b,0)/validPcts.length):null;

  return (
    <div style={{display:"flex",flexDirection:"column",gap:18}}>
      {/* Header */}
      <div style={{...card,background:"linear-gradient(135deg,"+P+"08,"+S+"08)",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:16}}>
        <div>
          <div style={{fontWeight:700,fontSize:22,color:"#1a1a1a"}}>{mo.label}</div>
          <div style={{fontSize:13,color:"#999",marginTop:2}}>
            {master.length
              ? <span>Master: <strong style={{color:"#555"}}>{master.length} employees</strong> · updated {new Date(mo.masterMeta.updatedAt).toLocaleDateString()}</span>
              : <span style={{color:"#e65100",fontWeight:600}}>No master list uploaded for this month</span>}
          </div>
        </div>
        <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
          <button style={mkBtn("white",P,"1.5px solid "+P)} onClick={()=>masterRef.current.click()}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1v7M3 5l3-3 3 3M1 10h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
            {master.length?"Update Master":"Upload Master CSV"}
          </button>
          <button style={mkBtn(P,"white")} onClick={()=>setShowSurveyForm(!showSurveyForm)}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1v10M1 6h10" stroke="white" strokeWidth="1.8" strokeLinecap="round"/></svg>
            Add Survey
          </button>
        </div>
      </div>

      {/* Add survey form */}
      {showSurveyForm&&(
        <div style={{...card,display:"flex",gap:12,alignItems:"flex-end",flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:200}}>
            <div style={{fontSize:12,color:"#888",fontWeight:600,marginBottom:5}}>Survey Name</div>
            <input value={newSurveyName} onChange={e=>setNewSurveyName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addSurvey()}
              placeholder="e.g. Engagement Survey"
              style={{width:"100%",padding:"9px 12px",borderRadius:8,border:"1.5px solid #e5e5e5",fontFamily:"Arial, sans-serif",fontSize:14,boxSizing:"border-box"}}/>
          </div>
          <button style={mkBtn(P,"white")} onClick={addSurvey}>Add</button>
          <button style={mkBtn("white","#999","1.5px solid #e5e5e5")} onClick={()=>setShowSurveyForm(false)}>Cancel</button>
        </div>
      )}

      {/* Survey list */}
      {surveys.length>0&&(
        <div style={card}>
          <div style={{fontWeight:700,fontSize:15,color:"#1a1a1a",marginBottom:16}}>Surveys in {mo.label}</div>
          <div style={{display:"flex",flexDirection:"column",gap:10}}>
            {svCompliances.map(({sv,pct})=>(
              <div key={sv.id} style={{borderRadius:10,border:pct===null?"1.5px dashed "+P:"1.5px solid #f0f0f0",background:pct===null?P+"05":"#FAFAFA"}}>
                <div style={{display:"flex",alignItems:"center",gap:14,padding:"12px 16px",flexWrap:"wrap"}}>
                  <div style={{flex:1,minWidth:140}}>
                    {editingSurveyId===sv.id?(
                      <div style={{display:"flex",gap:8,alignItems:"center"}}>
                        <input autoFocus value={editingSurveyName} onChange={e=>setEditingSurveyName(e.target.value)}
                          onKeyDown={e=>{if(e.key==="Enter")renameSurvey(sv.id,editingSurveyName);if(e.key==="Escape")setEditingSurveyId(null);}}
                          style={{padding:"5px 10px",borderRadius:6,border:"1.5px solid "+P,fontFamily:"Arial, sans-serif",fontSize:14,fontWeight:600,flex:1}}/>
                        <button style={mkBtn(P,"white")} onClick={()=>renameSurvey(sv.id,editingSurveyName)}>Save</button>
                        <button style={mkBtn("white","#999","1px solid #e5e5e5")} onClick={()=>setEditingSurveyId(null)}>Cancel</button>
                      </div>
                    ):(
                      <div style={{display:"flex",alignItems:"center",gap:8}}>
                        <span style={{fontWeight:600,fontSize:14,color:"#333"}}>{sv.name}</span>
                        <button onClick={()=>{setEditingSurveyId(sv.id);setEditingSurveyName(sv.name);}} style={{background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:13,padding:2}}>✏️</button>
                      </div>
                    )}
                    {sv.meta
                      ?<div style={{fontSize:11,color:"#bbb",marginTop:2}}>Updated {new Date(sv.meta.updatedAt).toLocaleDateString()} · {sv.respondents?.length||0} respondents</div>
                      :<div style={{fontSize:11,color:P,marginTop:2,fontWeight:600}}>No respondents file uploaded yet</div>}
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:10}}>
                    {pct!==null&&<Badge pct={pct}/>}
                    <button style={mkBtn(pct===null?P:"white",pct===null?"white":"#888",pct===null?"none":"1px solid #e5e5e5")}
                      onClick={()=>{setUploadTarget({monthId:mo.id,surveyId:sv.id});surveyRef.current.click();}}>
                      <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M5.5 1v7M2.5 4l3-3 3 3M1 9.5H10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      {pct===null?"Upload Respondents CSV":"Update CSV"}
                    </button>
                    <button onClick={()=>deleteSurveyItem(sv.id)} style={{background:"none",border:"none",cursor:"pointer",color:"#ddd",fontSize:13,padding:2}}>✕</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {monthAvgPct!==null&&(
            <div style={{marginTop:14,padding:"12px 16px",background:S+"10",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <span style={{fontWeight:700,fontSize:14,color:S}}>Average compliance</span>
              <span style={{fontWeight:700,fontSize:24,color:S}}>{monthAvgPct}%</span>
            </div>
          )}
        </div>
      )}

      {surveys.length===0&&(
        <div style={{...card,textAlign:"center",padding:40,color:"#ccc"}}>
          <div style={{fontSize:15}}>No surveys added yet — use "Add Survey" above</div>
        </div>
      )}

      {/* Chart + table + unregistered */}
      {combinedStats&&(
        <div style={{display:"flex",flexDirection:"column",gap:18}}>

          {/* Chart */}
          <div style={card}>
            <div style={{fontWeight:700,fontSize:15,color:"#1a1a1a",marginBottom:4}}>Area compliance by survey</div>
            <div style={{fontSize:12,color:"#aaa",marginBottom:14}}>Individual surveys and average</div>
            <div style={{display:"flex",gap:12,flexWrap:"wrap",marginBottom:18}}>
              {[[combinedStats.overallCompliance+"%","Overall",P],[combinedStats.totalResponded,"Responded",S],[combinedStats.totalEmployees-combinedStats.totalResponded,"Pending","#FF8C42"]].map(([v,l,c])=>(
                <div key={l} style={{background:"#FAFAFA",borderRadius:10,padding:"10px 18px",textAlign:"center"}}>
                  <div style={{fontSize:24,fontWeight:700,color:c}}>{v}</div>
                  <div style={{fontSize:11,color:"#aaa",fontWeight:600}}>{l}</div>
                </div>
              ))}
            </div>
            <div style={{display:"flex",flexWrap:"wrap",gap:14,marginBottom:16}}>
              {svStats.map((ss,i)=>(
                <span key={i} style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:"#555"}}>
                  <span style={{width:10,height:10,borderRadius:2,background:SV_COLORS[i%SV_COLORS.length],display:"inline-block"}}/>
                  {ss.name}
                </span>
              ))}
              <span style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:"#555"}}>
                <span style={{width:10,height:10,borderRadius:2,background:P,display:"inline-block"}}/>
                Average
              </span>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData} margin={{top:5,right:10,bottom:75,left:0}} barCategoryGap="20%" barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f5f5f5"/>
                <XAxis dataKey="name" tick={{fontSize:11,fill:"#aaa"}} angle={-38} textAnchor="end" interval={0}/>
                <YAxis domain={[0,100]} tick={{fontSize:11,fill:"#ccc"}} unit="%"/>
                <Tooltip formatter={(v,n)=>[v!==null?v+"%":"N/A",n]} contentStyle={{borderRadius:8,border:"1px solid #f0f0f0",fontFamily:"Arial, sans-serif",fontSize:12}}/>
                {svStats.map((ss,i)=>(
                  <Bar key={ss.name} dataKey={ss.name} fill={SV_COLORS[i%SV_COLORS.length]} radius={[4,4,0,0]} maxBarSize={28}/>
                ))}
                <Bar dataKey="Average" fill={P} radius={[4,4,0,0]} maxBarSize={28}/>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Table */}
          <div style={card}>
            <div style={{fontWeight:700,fontSize:15,color:"#1a1a1a",marginBottom:4}}>Area breakdown by survey</div>
            <div style={{fontSize:12,color:"#aaa",marginBottom:16}}>Click any survey cell to see responded and pending people</div>
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
                <thead>
                  <tr style={{borderBottom:"2px solid #f5f5f5"}}>
                    <th style={{textAlign:"left",padding:"8px 12px",color:"#bbb",fontWeight:600,fontSize:12,textTransform:"uppercase",letterSpacing:0.4,minWidth:120}}>Area</th>
                    <th style={{textAlign:"right",padding:"8px 12px",color:"#bbb",fontWeight:600,fontSize:12,minWidth:60}}>Total</th>
                    {svStats.map((ss,i)=>(
                      <th key={i} style={{textAlign:"right",padding:"8px 12px",fontWeight:700,fontSize:12,minWidth:100,color:SV_COLORS[i%SV_COLORS.length]}}>
                        <span style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:4}}>
                          <span style={{width:8,height:8,borderRadius:2,background:SV_COLORS[i%SV_COLORS.length],display:"inline-block"}}/>
                          {ss.name}
                        </span>
                      </th>
                    ))}
                    <th style={{textAlign:"right",padding:"8px 12px",fontWeight:700,fontSize:12,minWidth:80,color:P}}>
                      <span style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:4}}>
                        <span style={{width:8,height:8,borderRadius:2,background:P,display:"inline-block"}}/>
                        Average
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {combinedStats.areaData.map((row,i)=>{
                    const chartRow=chartData.find(c=>c.name===row.name);
                    const rows=[];
                    rows.push(
                      <tr key={"r"+i} style={{borderBottom:"1px solid #f8f8f8",background:"white"}}>
                        <td style={{padding:"11px 12px",color:"#333",fontWeight:500}}>
                          <span style={{display:"flex",alignItems:"center",gap:6}}>
                            <span style={{width:10,height:10,borderRadius:3,background:AREA_COLORS[i%AREA_COLORS.length],display:"inline-block",flexShrink:0}}/>
                            {row.name}
                          </span>
                        </td>
                        <td style={{padding:"11px 12px",textAlign:"right",color:"#777"}}>{row.total}</td>
                        {svStats.map((ss,j)=>{
                          const val=chartRow?chartRow[ss.name]:null;
                          const svArea=ss.stats.areaData.find(a=>a.name===row.name);
                          const pending=svArea?svArea.pending.length:null;
                          const isOpen=expandedCell&&expandedCell.area===row.name&&expandedCell.survey===ss.name;
                          return (
                            <td key={j} style={{padding:"11px 12px",textAlign:"right"}}>
                              {val!==null?(
                                <button onClick={()=>setExpandedCell(isOpen?null:{area:row.name,survey:ss.name})}
                                  style={{background:isOpen?"#f5f5f5":"none",border:"none",cursor:"pointer",padding:"4px 6px",borderRadius:6,display:"flex",flexDirection:"column",alignItems:"flex-end",gap:3}}>
                                  <Badge pct={val}/>
                                  {pending!==null&&(
                                    <span style={{fontSize:10,color:pending>0?"#e65100":"#2e7d32",fontWeight:600,whiteSpace:"nowrap"}}>
                                      {pending>0?pending+" pending":"all responded"}
                                    </span>
                                  )}
                                </button>
                              ):<span style={{color:"#ddd",fontSize:12}}>—</span>}
                            </td>
                          );
                        })}
                        <td style={{padding:"11px 12px",textAlign:"right"}}>
                          {chartRow&&chartRow["Average"]!==null?<Badge pct={chartRow["Average"]}/>:<span style={{color:"#ddd",fontSize:12}}>—</span>}
                        </td>
                      </tr>
                    );
                    if(expandedCell&&expandedCell.area===row.name){
                      const ss=svStats.find(s=>s.name===expandedCell.survey);
                      const svArea=ss?ss.stats.areaData.find(a=>a.name===row.name):null;
                      const color=SV_COLORS[svStats.indexOf(ss)%SV_COLORS.length];
                      if(ss&&svArea){
                        rows.push(<PeoplePanel key={"panel"+i} svArea={svArea} svName={ss.name} color={color} onClose={()=>setExpandedCell(null)}/>);
                      }
                    }
                    return rows;
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Unregistered */}
          {combinedStats.unregistered.length>0&&(
            <div style={{...card,borderLeft:"4px solid #FF8C42",borderRadius:"0 16px 16px 0"}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                <span style={{fontSize:16}}>⚠️</span>
                <div style={{fontWeight:700,fontSize:15,color:"#1a1a1a"}}>Unregistered respondents</div>
                <span style={{background:"#fff3e0",color:"#e65100",padding:"2px 10px",borderRadius:20,fontSize:12,fontWeight:700}}>{combinedStats.unregistered.length}</span>
              </div>
              <div style={{fontSize:13,color:"#888",marginBottom:16}}>Match each person to their correct master entry, or mark them as inactive to dismiss them.</div>
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {combinedStats.unregistered.map((r,i)=>{
                  const mapped=emailMappings[r.email];
                  return (
                    <div key={i} style={{padding:"12px 14px",background:mapped?S+"08":"#fff8f5",borderRadius:10,border:"1px solid "+(mapped?S+"33":"#ffe0cc")}}>
                      <div style={{display:"flex",alignItems:"flex-start",gap:12,flexWrap:"wrap"}}>
                        <div style={{minWidth:180,flex:1}}>
                          <div style={{fontWeight:600,fontSize:13,color:"#333"}}>{r.name||"Unknown"}</div>
                          <div style={{fontSize:11,color:"#aaa",fontFamily:"monospace",marginTop:2}}>{r.email}</div>
                        </div>
                        <div style={{display:"flex",alignItems:"center",gap:8,flex:2,minWidth:220}}>
                          <span style={{fontSize:12,color:"#aaa",whiteSpace:"nowrap"}}>Match to →</span>
                          <EmployeeSearch master={master} value={mapped||null} onChange={val=>setEmailMapping(r.email,val)} placeholder="Search by name or email..."/>
                        </div>
                        <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                          {mapped&&<span style={{fontSize:11,fontWeight:700,color:"#2e7d32",background:"#e8f5e9",padding:"3px 10px",borderRadius:20,whiteSpace:"nowrap"}}>Counting toward compliance</span>}
                          {pendingInactive===r.email?(
                            <div style={{display:"flex",alignItems:"center",gap:6,background:"#fce4ec",borderRadius:8,padding:"4px 10px"}}>
                              <span style={{fontSize:12,color:"#c62828",fontWeight:600}}>Mark as inactive?</span>
                              <button onClick={()=>confirmInactive(r.email)} style={{...mkBtn("#c62828","white","none"),padding:"3px 10px",fontSize:11}}>Yes</button>
                              <button onClick={()=>setPendingInactive(null)} style={{...mkBtn("white","#999","1px solid #e5e5e5"),padding:"3px 10px",fontSize:11}}>No</button>
                            </div>
                          ):(
                            <button onClick={()=>setPendingInactive(r.email)} style={{...mkBtn("#fce4ec","#c62828","none"),padding:"6px 12px",fontSize:12}}>
                              🗑 Inactive
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function App(){
  const [months,setMonths]=useState({});
  const [activeMonthId,setActiveMonthId]=useState(null);
  const [viewMode,setViewMode]=useState("month");
  const [selectedMonthIds,setSelectedMonthIds]=useState(new Set());
  const [loading,setLoading]=useState(true);
  const [showMonthForm,setShowMonthForm]=useState(false);
  const [nmMonth,setNmMonth]=useState(new Date().getMonth());
  const [nmYear,setNmYear]=useState(new Date().getFullYear());
  const [uploadTarget,setUploadTarget]=useState(null);
  const masterRef=useRef();
  const surveyRef=useRef();
  const backupRef=useRef();

  useEffect(()=>{
    (async()=>{
      try{
        const mo=await window.storage.get("sc4_months");
        if(mo){const p=JSON.parse(mo.value);setMonths(p);const ids=Object.keys(p);if(ids.length)setActiveMonthId(ids[ids.length-1]);}
      }catch(e){}
      setLoading(false);
    })();
  },[]);

  async function saveMonths(mo){
    setMonths(mo);
    try{await window.storage.set("sc4_months",JSON.stringify(mo));}catch(e){}
  }

  function exportBackup(){
    const json=JSON.stringify(months,null,2);
    const dataUrl="data:application/json;charset=utf-8,"+encodeURIComponent(json);
    const a=document.createElement("a");
    a.href=dataUrl;
    a.download="compliance_backup_"+new Date().toISOString().slice(0,10)+".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function onBackupFile(e){
    const f=e.target.files[0]; if(!f) return;
    const r=new FileReader();
    r.onload=ev=>{
      try{
        const parsed=JSON.parse(ev.target.result);
        saveMonths(parsed);
        const ids=Object.keys(parsed);
        if(ids.length) setActiveMonthId(ids[ids.length-1]);
      }catch(err){
        console.error("Backup restore failed",err);
      }
    };
    r.readAsText(f); e.target.value="";
  }

  function onMasterFile(e){
    const f=e.target.files[0]; if(!f||!activeMonthId) return;
    const r=new FileReader();
    r.onload=ev=>{
      const parsed=parseMasterCSV(ev.target.result);
      saveMonths({...months,[activeMonthId]:{...months[activeMonthId],master:parsed,masterMeta:{name:f.name,updatedAt:new Date().toISOString(),count:parsed.length}}});
    };
    r.readAsText(f); e.target.value="";
  }

  function onSurveyFile(e){
    const f=e.target.files[0]; if(!f||!uploadTarget) return;
    const{monthId,surveyId}=uploadTarget;
    const r=new FileReader();
    r.onload=ev=>{
      const respondents=parseSurveyCSV(ev.target.result);
      saveMonths({...months,[monthId]:{...months[monthId],surveys:{...months[monthId].surveys,[surveyId]:{...months[monthId].surveys[surveyId],respondents,meta:{name:f.name,updatedAt:new Date().toISOString()}}}}});
    };
    r.readAsText(f); e.target.value=""; setUploadTarget(null);
  }

  function createMonth(){
    const id=nmYear+"-"+nmMonth;
    if(!months[id]) saveMonths({...months,[id]:{id,month:nmMonth,year:nmYear,label:MONTHS[nmMonth]+" "+nmYear,surveys:{},master:[],masterMeta:null,emailMappings:{},inactiveEmails:[],createdAt:new Date().toISOString()}});
    setActiveMonthId(id); setShowMonthForm(false);
  }

  function deleteMonth(id,e){
    e.stopPropagation();
    const{[id]:_,...rest}=months; saveMonths(rest);
    if(activeMonthId===id){const ids=Object.keys(rest);setActiveMonthId(ids.length?ids[ids.length-1]:null);}
    setSelectedMonthIds(prev=>{const n=new Set(prev);n.delete(id);return n;});
  }

  function toggleMonthSelection(id){
    setSelectedMonthIds(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);return n;});
  }

  function monthAvg(mo){
    const svs=Object.values(mo.surveys||{});
    const inactive=new Set(mo.inactiveEmails||[]);
    const vals=svs.map(sv=>{
      if(!sv.respondents?.length||!mo.master?.length) return null;
      return computeStats(mo.master,sv.respondents,mo.emailMappings||{},inactive).overallCompliance;
    }).filter(x=>x!==null);
    return vals.length?Math.round(vals.reduce((a,b)=>a+b,0)/vals.length):null;
  }

  const sortedMonths=Object.values(months).sort((a,b)=>a.year!==b.year?a.year-b.year:a.month-b.month);
  const activeMonth=activeMonthId?months[activeMonthId]:null;
  const selectedMonths=sortedMonths.filter(mo=>selectedMonthIds.has(mo.id));
  const generalStats=viewMode==="general"&&selectedMonths.length?computeGeneralStats(selectedMonths):null;

  if(loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100vh",fontFamily:"Arial, sans-serif",color:P,fontSize:16,fontWeight:700}}>Loading...</div>;

  return (
    <div style={{minHeight:"100vh",background:"#F5F5F7",fontFamily:"Arial, sans-serif"}}>
      <input type="file" accept=".csv" ref={masterRef} onChange={onMasterFile} style={{display:"none"}}/>
      <input type="file" accept=".csv" ref={surveyRef} onChange={onSurveyFile} style={{display:"none"}}/>
      <input type="file" accept=".json" ref={backupRef} onChange={onBackupFile} style={{display:"none"}}/>

      {/* Header */}
      <div style={{background:"white",borderBottom:"1px solid #f0f0f0",position:"sticky",top:0,zIndex:99}}>
        <div style={{maxWidth:1280,margin:"0 auto",padding:"0 28px",display:"flex",alignItems:"center",gap:12,height:56,flexWrap:"wrap"}}>
          <div style={{width:32,height:32,background:P,borderRadius:8,display:"flex",alignItems:"center",justifyContent:"center"}}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="1" y="8" width="3" height="7" rx="1" fill="white"/><rect x="6" y="5" width="3" height="10" rx="1" fill="white"/><rect x="11" y="2" width="3" height="13" rx="1" fill="white"/></svg>
          </div>
          <span style={{fontWeight:700,fontSize:16,color:"#1a1a1a"}}>Survey Compliance Dashboard</span>
          <div style={{flex:1}}/>
          <button onClick={exportBackup} style={{...mkBtn("white","#555","1px solid #e5e5e5"),fontSize:12,padding:"6px 14px"}}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1v7M3 6l3 3 3-3M1 10h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
            Save backup
          </button>
          <button onClick={()=>backupRef.current.click()} style={{...mkBtn("white",S,"1px solid "+S),fontSize:12,padding:"6px 14px"}}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 8V1M3 3l3-3 3 3M1 10h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg>
            Restore backup
          </button>
          <div style={{display:"flex",background:"#f5f5f5",borderRadius:8,padding:3,gap:2}}>
            {[["month","Monthly"],["general","General"]].map(([mode,label])=>(
              <button key={mode} onClick={()=>setViewMode(mode)} style={{...mkBtn(viewMode===mode?P:"transparent",viewMode===mode?"white":"#888","none"),padding:"6px 16px",borderRadius:6,fontSize:12}}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main style={{maxWidth:1280,margin:"0 auto",padding:"28px"}}>
        {/* Month cards */}
        <div style={{marginBottom:28}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
            <div>
              <span style={{fontWeight:700,fontSize:16,color:"#1a1a1a"}}>Month Dashboards</span>
              {viewMode==="general"&&<span style={{fontSize:13,color:"#aaa",marginLeft:10}}>Select months to compare</span>}
            </div>
            {viewMode==="month"&&(
              <button style={mkBtn(P,"white")} onClick={()=>setShowMonthForm(!showMonthForm)}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1v10M1 6h10" stroke="white" strokeWidth="1.8" strokeLinecap="round"/></svg>
                New Month
              </button>
            )}
          </div>

          {showMonthForm&&viewMode==="month"&&(
            <div style={{...card,marginBottom:14,display:"flex",gap:12,alignItems:"flex-end",flexWrap:"wrap"}}>
              <div>
                <div style={{fontSize:12,color:"#888",fontWeight:600,marginBottom:5}}>Month</div>
                <select value={nmMonth} onChange={e=>setNmMonth(+e.target.value)} style={{padding:"9px 12px",borderRadius:8,border:"1.5px solid #e5e5e5",fontFamily:"Arial, sans-serif",fontSize:14}}>
                  {MONTHS.map((m,i)=><option key={i} value={i}>{m}</option>)}
                </select>
              </div>
              <div>
                <div style={{fontSize:12,color:"#888",fontWeight:600,marginBottom:5}}>Year</div>
                <input type="number" value={nmYear} onChange={e=>setNmYear(+e.target.value)} style={{width:90,padding:"9px 12px",borderRadius:8,border:"1.5px solid #e5e5e5",fontFamily:"Arial, sans-serif",fontSize:14}}/>
              </div>
              <button style={mkBtn(P,"white")} onClick={createMonth}>Create Dashboard</button>
              <button style={mkBtn("white","#999","1.5px solid #e5e5e5")} onClick={()=>setShowMonthForm(false)}>Cancel</button>
            </div>
          )}

          <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
            {sortedMonths.length===0&&(
              <div style={{...card,flex:1,minHeight:110,display:"flex",alignItems:"center",justifyContent:"center",color:"#ccc",fontSize:14,borderStyle:"dashed"}}>
                No month dashboards yet — create one above
              </div>
            )}
            {sortedMonths.map(mo=>{
              const isActive=viewMode==="month"&&activeMonthId===mo.id;
              const isSelected=viewMode==="general"&&selectedMonthIds.has(mo.id);
              const avg=monthAvg(mo);
              const svCount=Object.keys(mo.surveys||{}).length;
              return (
                <div key={mo.id} onClick={()=>viewMode==="month"?setActiveMonthId(mo.id):toggleMonthSelection(mo.id)}
                  style={{...card,minWidth:130,cursor:"pointer",position:"relative",borderTop:"4px solid "+(isActive||isSelected?P:"#e5e5e5"),boxShadow:(isActive||isSelected)?"0 4px 18px rgba(255,64,64,0.13)":card.boxShadow,transform:(isActive||isSelected)?"translateY(-2px)":"none",transition:"all 0.15s"}}>
                  {viewMode==="general"&&(
                    <div style={{position:"absolute",top:10,left:10,width:16,height:16,borderRadius:4,border:"2px solid "+(isSelected?P:"#ddd"),background:isSelected?P:"white",display:"flex",alignItems:"center",justifyContent:"center"}}>
                      {isSelected&&<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                    </div>
                  )}
                  {viewMode==="month"&&<button onClick={e=>deleteMonth(mo.id,e)} style={{position:"absolute",top:8,right:8,background:"none",border:"none",cursor:"pointer",color:"#ddd",fontSize:12,lineHeight:1,padding:2}}>✕</button>}
                  <div style={{fontSize:11,fontWeight:700,color:(isActive||isSelected)?P:"#aaa",textTransform:"uppercase",letterSpacing:0.5,marginBottom:6,marginLeft:viewMode==="general"?20:0}}>{MONTHS[mo.month].slice(0,3)} {mo.year}</div>
                  {avg!==null?<div style={{fontSize:30,fontWeight:700,color:(isActive||isSelected)?P:"#333"}}>{avg}%</div>:<div style={{fontSize:12,color:"#ccc",marginTop:4}}>No data</div>}
                  <div style={{fontSize:11,color:"#bbb",marginTop:5}}>{svCount} survey{svCount!==1?"s":""}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* General view */}
        {viewMode==="general"&&(
          <div style={{display:"flex",flexDirection:"column",gap:18}}>
            {selectedMonths.length===0&&(
              <div style={{...card,textAlign:"center",padding:52,color:"#ccc"}}>
                <div style={{fontSize:32,marginBottom:12}}>☝️</div>
                <div style={{fontSize:15}}>Select one or more months above to compare them</div>
              </div>
            )}
            {generalStats&&(
              <div style={{display:"flex",flexDirection:"column",gap:18}}>
                <div style={{...card,background:"linear-gradient(135deg,"+P+"08,"+S+"08)"}}>
                  <div style={{fontWeight:700,fontSize:18,color:"#1a1a1a",marginBottom:16}}>General Overview</div>
                  <div style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"stretch"}}>
                    <div style={{background:"white",borderRadius:12,padding:"14px 24px",textAlign:"center",border:"2px solid "+S+"20",minWidth:140}}>
                      <div style={{fontSize:42,fontWeight:700,color:S}}>{generalStats.overallAvg}%</div>
                      <div style={{fontSize:12,color:"#aaa",fontWeight:600,marginTop:2}}>Overall average</div>
                      <div style={{fontSize:11,color:"#ccc",marginTop:2}}>{selectedMonths.length} months selected</div>
                    </div>
                    {generalStats.monthStats.map((ms,i)=>(
                      <div key={i} style={{background:"white",borderRadius:12,padding:"14px 20px",textAlign:"center",border:"1px solid #f0f0f0",minWidth:110}}>
                        <div style={{fontSize:28,fontWeight:700,color:P}}>{ms.overallCompliance}%</div>
                        <div style={{fontSize:12,color:"#aaa",fontWeight:600,marginTop:2}}>{ms.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={card}>
                  <div style={{fontWeight:700,fontSize:15,color:"#1a1a1a",marginBottom:4}}>Average compliance by area</div>
                  <div style={{fontSize:12,color:"#aaa",marginBottom:18}}>Averaged across selected months</div>
                  <ResponsiveContainer width="100%" height={270}>
                    <BarChart data={generalStats.areaData} margin={{top:5,right:10,bottom:70,left:0}}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f5f5f5"/>
                      <XAxis dataKey="name" tick={{fontSize:11,fill:"#aaa"}} angle={-38} textAnchor="end" interval={0}/>
                      <YAxis domain={[0,100]} tick={{fontSize:11,fill:"#ccc"}} unit="%"/>
                      <Tooltip formatter={v=>[v+"%","Avg. Compliance"]} contentStyle={{borderRadius:8,border:"1px solid #f0f0f0",fontFamily:"Arial, sans-serif",fontSize:13}}/>
                      <Bar dataKey="compliance" radius={[6,6,0,0]} maxBarSize={52}>
                        {generalStats.areaData.map((_,i)=><Cell key={i} fill={AREA_COLORS[i%AREA_COLORS.length]}/>)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div style={card}>
                  <div style={{fontWeight:700,fontSize:15,color:"#1a1a1a",marginBottom:16}}>Area breakdown — average across selected months</div>
                  <table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}>
                    <thead>
                      <tr style={{borderBottom:"2px solid #f5f5f5"}}>
                        <th style={{textAlign:"left",padding:"8px 12px",color:"#bbb",fontWeight:600,fontSize:12,textTransform:"uppercase",letterSpacing:0.4}}>Area</th>
                        <th style={{textAlign:"right",padding:"8px 12px",color:"#bbb",fontWeight:600,fontSize:12,textTransform:"uppercase",letterSpacing:0.4}}>Avg. Compliance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {generalStats.areaData.map((row,i)=>(
                        <tr key={i} style={{borderBottom:"1px solid #f8f8f8"}}>
                          <td style={{padding:"11px 12px",color:"#333",fontWeight:500}}>
                            <span style={{display:"flex",alignItems:"center",gap:8}}>
                              <span style={{width:10,height:10,borderRadius:3,background:AREA_COLORS[i%AREA_COLORS.length],display:"inline-block",flexShrink:0}}/>
                              {row.name}
                            </span>
                          </td>
                          <td style={{padding:"11px 12px",textAlign:"right"}}><Badge pct={row.compliance}/></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Monthly view */}
        {viewMode==="month"&&(
          <div>
            {!activeMonth&&(
              <div style={{...card,textAlign:"center",padding:52,color:"#ccc"}}>
                <div style={{fontSize:15}}>Create a month dashboard above to get started</div>
              </div>
            )}
            {activeMonth&&(
              <MonthDetail
                mo={activeMonth}
                months={months}
                saveMonths={saveMonths}
                masterRef={masterRef}
                surveyRef={surveyRef}
                setUploadTarget={setUploadTarget}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
