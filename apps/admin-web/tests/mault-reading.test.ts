import test from "node:test";
import assert from "node:assert/strict";
import { readAllMault } from "../src/mault-reading.js";

test("Mault reads every page sequentially, including empty filtered pages", async () => {
  let calls=0,active=0; const progress:number[][]=[];
  const result=await readAllMault(async <T>(path:string,options?:{method?:string}) => {
    assert.equal(path,"/integrations/mault/read");assert.equal(options?.method,"POST");assert.equal(active++,0);
    await Promise.resolve();active--;calls++;return {staged:calls===2?0:200,more:calls<4,imported:0} as T;
  },(pages,copies)=>progress.push([pages,copies]),()=>false);
  assert.deepEqual(result,{complete:true,pages:4,copies:600});assert.deepEqual(progress,[[1,200],[2,200],[3,400],[4,600]]);
});
test("Mault stops after the in-flight page and resumes on a new explicit action",async()=>{
  let stop=false,calls=0;
  const request=async<T>()=>{calls++;stop=true;return{staged:200,more:true,imported:0}as T;};
  assert.deepEqual(await readAllMault(request,()=>{},()=>stop),{complete:false,pages:1,copies:200});assert.equal(calls,1);
  assert.deepEqual(await readAllMault(request,()=>{},()=>true),{complete:false,pages:0,copies:0});assert.equal(calls,1);
});
test("Mault does not retry failed or unexpected POST responses",async()=>{
  let calls=0;
  await assert.rejects(readAllMault(async()=>{calls++;throw Error("503 unknown outcome")},()=>{},()=>false),/503/);assert.equal(calls,1);
  await assert.rejects(readAllMault(async<T>()=>({staged:1,more:false,imported:1}as T),()=>{},()=>false),/inesperada/);
});
