// Isolated source-level tests; no real OCR, database, or email calls.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
async function runChecks(src) {
  const take=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<i)throw Error("missing "+a);return src.slice(i,j)};
  new Function(src);
  const helpers=take("function trackingCandidates(","function guessCarrier(");
  const functions=helpers+take("async function detectBarcode(","function showInlineCustomer(")+take("async function readPackagePhoto(","function renderLabelReadout(")+take("async function autoReceiveMatchedPhoto(","function setMode(")+take("function applyRecoveredCustomer(","async function runDeepRecovery(")+take("async function analyzeTransferImage(",'$("transferPhoto").onchange=');
  const setup=String.raw`
    let intakeReadToken=0,intakeTrackingConflictToken=0,intakeOcrText="",intakeOcrName="",intakeOcrAddress="",intakeTiming={},saves=0;
    let fixture={text:"",codes:[],recovery:"",match:false};
    const customer={id:"synthetic-id",name:"Synthetic Recipient",email:"test@example.invalid"};
    const workspace={customers:[customer]};
    const nodes=new Map();
    const $=id=>{if(!nodes.has(id))nodes.set(id,{value:"",textContent:"",classList:{add(){},remove(){}}});return nodes.get(id)};
    const window={BarcodeDetector:true,ParcelSnapKnownMatcher:{matchDirectory(){return fixture.match?{status:"MATCHED",customer}:{status:"NO_MATCH",customer:null}}}};
    class BarcodeDetector{async detect(){return fixture.codes.map(rawValue=>({rawValue}))}}
    const performance={now:()=>1000},toCanvas=async x=>x,estimateSkewDegrees=()=>0,deskewCanvas=x=>x;
    const fastOcrRecognizeDetailed=async()=>({text:fixture.text,blocks:[]}),flattenOcrLines=()=>[],stopRecoveryOcr=()=>{};
    const resetIntakeTiming=(token)=>{intakeTiming={read_token:token}};
    const decideCustomer=()=>fixture.match?{customer,status:"MATCHED",score:1}:{status:"NO_MATCH"};
    const extractNameCandidate=()=>"",guessRecipientAddress=()=>"",guessCarrier=()=>"",showInlineCustomer=()=>{},hideInlineCustomer=()=>{},renderLabelReadout=()=>{};
    const runDeepRecovery=async()=>null,canBackgroundReplaceCustomer=()=>true,intakeTimingSummary=()=>"";
    const receivePackage=async()=>{saves++};
    const fastOcrRecognize=async x=>x==="enhanced"?fixture.recovery:fixture.text,enhanceForReading=async()=>"enhanced",loadImage=async x=>x;
  `;
  const api=new Function(setup+functions+String.raw`
    return {guessTracking,reconcileTracking,detectBarcode,readPackagePhoto,autoReceiveMatchedPhoto,applyRecoveredCustomer,analyzeTransferImage,
      setFixture:f=>{fixture={text:"",codes:[],recovery:"",match:false,...f};nodes.clear();},
      state:()=>({token:intakeReadToken,tracking:$("receiveTracking").value,message:$("processingDetail").textContent,result:$("receiveResult").textContent,saves}),
      customer};
  `)();
  const rows=[];
  function check(name,pass){rows.push({name,pass:!!pass})}
  const a="TBA123456789012",b="TBA123456789013",ups="1Z999AA10123456784";
  const fixtures=[
    ["address word","FICTIONAL BOULEVARD",[],"",false],
    ["UPS after address","FICTIONAL BOULEVARD\n"+ups,[],ups,false],
    ["Amazon",a,[],a,false],
    ["partial","TBA12345678901",[],"",false],
    ["embedded","X"+a,[],"",false],
    ["USPS heading","USPS TRACKING #\n9400 1000 0000 0000 0000 00",[],"9400100000000000000000",false],
    ["unanchored numeric","9400100000000000000000",[],"",false],
    ["printed conflict",a+"\n"+b,[],"",true],
    ["arbitrary QR","",["https://example.invalid/parcel"],"",false],
    ["retail UPC","",["123456789012"],"",false],
    ["matching barcode",a,[a],a,false],
    ["conflicting barcode",a,[b],"",true],
    ["multiple barcodes","",[a,b],"",true],
    ["barcode-only UPS","",[ups],ups,false],
    ["repeat OCR",a+"\n"+a,[],a,false]];
  for(const [name,text,codes,w,c] of fixtures){const got=api.reconcileTracking(text,codes);check(name,got.tracking===w&&got.conflict===c)}
  api.setFixture({text:"FICTIONAL BOULEVARD\n"+ups,codes:["https://example.invalid/parcel"],match:true});
  let result=await api.readPackagePhoto({width:1,height:1});
  check("actual readPackagePhoto rejects QR and uses printed UPS",result.tracking===ups&&api.state().tracking===ups);
  await api.autoReceiveMatchedPhoto(result,null);await api.autoReceiveMatchedPhoto(result,null);
  check("two automatic attempts cause zero saves",api.state().saves===0&&api.state().result.includes("manually"));
  api.setFixture({text:a,codes:[b],match:true});
  result=await api.readPackagePhoto({width:1,height:1});
  check("actual reader clears conflicting field",result.tracking===""&&api.state().message.includes("Conflicting tracking"));
  api.applyRecoveredCustomer({customer:api.customer},a);
  check("background recovery does not reinsert disputed tracking",api.state().tracking===""&&api.state().saves===0);
  api.setFixture({text:a,codes:[b],recovery:a,match:false});
  result=await api.analyzeTransferImage("original");
  check("transfer recovery retains conflict",result.tracking==="");
  api.setFixture({text:"",codes:[a,b]});
  const decoded=await api.detectBarcode("original");
  check("barcode adapter retains multiple decoded values",decoded.length===2);
  return rows;
}
const source=readFileSync(new URL("./app.js",import.meta.url),"utf8");
for(const result of await runChecks(source)){test(result.name,()=>assert.equal(result.pass,true));}
