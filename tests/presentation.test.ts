import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { mapSchema, type Source, type AnalyzedSource } from "../lib/types";
import { DEFAULT_VIEW, percentageShares, readView, sampleView, spectrumGeometry, viewQuery } from "../lib/view-state";
import { diverseSample, rankSources, representatives } from "../lib/ranking";

const demos = [
  ["gap-year", 30, 24, 22, 2, 4, "E79264F710DB8F4E3114D27871844435FF59111C771571B15BFF1D91871A179D"],
  ["ai-programmers", 30, 24, 20, 4, 3, "A914C46EAD4407D27C710C1F221EE4656FDD1157A5542D0A0BCB93754DA39048"],
  ["running-knees", 18, 14, 14, 0, 3, "FDD042A284F42BA391D58737E32017792B4B139650A0CB62760608C278DD10E8"]
] as const;
describe("shared sample universe", () => {
  for (const [id,total,readable,grouped,unknown,camps,hash] of demos) {
    const data = readFileSync(`data/snapshots/${id}.json`), map = mapSchema.parse(JSON.parse(data.toString()));
    it(`${id}: preserves snapshot bytes and reconciles all counts`, () => {
      expect(createHash("sha256").update(data).digest("hex").toUpperCase()).toBe(hash);
      const view=sampleView(map); expect(map.sources).toHaveLength(total);expect(view.sources).toHaveLength(readable);
      expect(view.stats.counted).toBe(grouped);expect(view.stats.unknown).toBe(unknown);expect(view.unassigned).toHaveLength(unknown);expect(view.active).toHaveLength(camps);
      expect(view.stats.counted+view.stats.unknown).toBe(view.sources.length);
      expect(percentageShares(view.stats.counts).reduce((a,b)=>a+b,0)).toBe(100);
    });
    it(`${id}: camp focus keeps denominator and cross-camp context`, () => {
      const base=sampleView(map), focused=sampleView(map,{...DEFAULT_VIEW,camp:map.camps[0].id});
      expect(focused.stats).toEqual(base.stats);expect(focused.consensus).toEqual(base.consensus);
      expect(sampleView(map,{...DEFAULT_VIEW,clean:false}).sources).toHaveLength(total);
    });
  }
  it("has no fabricated data when all sources are excluded", () => {
    const map=mapSchema.parse(JSON.parse(readFileSync("data/snapshots/running-knees.json","utf8")));
    const v=sampleView(map,{...DEFAULT_VIEW,evidence:"policy"});expect(v.stats.counted).toBe(0);expect(v.active).toHaveLength(0);expect(v.consensus).toHaveLength(0);
  });
});
describe("shareable view state", () => {
  it("separates up to four co-located camps while preserving area ratios", () => {
    for(const mobile of [true,false])for(const n of [1,2,3,4]){
      const points=Array.from({length:n},(_,i)=>spectrumGeometry(i,n,0,1/n,mobile));
      for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)expect(Math.hypot(points[i].x-points[j].x,points[i].y-points[j].y)).toBeGreaterThanOrEqual(points[i].radius+points[j].radius);
    }
    const small=spectrumGeometry(0,4,0,.1,true),large=spectrumGeometry(1,4,0,.4,true);expect(large.radius**2/small.radius**2).toBeCloseTo(4);
  });
  it("round trips all controls without changing the question route", () => {
    const state={...DEFAULT_VIEW,view:"explore" as const,camp:"c2",expanded:"c2",clean:false,evidenceOnly:true,evidence:"research",time:"unknown" as const};
    expect(readView(viewQuery(state),["c1","c2"])).toEqual(state);
  });
  it("ignores malformed or obsolete filter values", () => {
    expect(readView("?view=hack&camp=missing&time=bad&evidence=bad&expanded=missing",["c1"])).toEqual(DEFAULT_VIEW);
  });
  it("apportions rounding without claiming more than 100%", () => {expect(percentageShares([1,1,1])).toEqual([34,33,33]);expect(percentageShares([0,0])).toEqual([0,0]);});
});
function source(id:string,overrides:Partial<Source>={}):Source {return {id,url:`https://www.zhihu.com/question/1/answer/${id}`,questionUrl:"https://www.zhihu.com/question/1",questionTitle:"问题",summary:"公开摘要",via:"search",retrievalScore:1/61,...overrides};}
describe("bounded popularity and coverage", () => {
  it("does not let massive popularity beat strong relevance", () => {expect(rankSources([source("high",{votes:1_000_000,retrievalScore:.001}),source("relevant",{votes:1,retrievalScore:.02})])[0].id).toBe("relevant");});
  it("treats unknown votes as neutral, rather than zero", () => {const r=rankSources([source("zero",{votes:0}),source("unknown"),source("popular",{votes:100})]);expect(r.map(s=>s.id)).toEqual(["popular","unknown","zero"]);});
  it("reserves a minority retrieval angle before filling globally", () => {
    const input=[...Array.from({length:20},(_,i)=>source(String(i),{queryAngles:["majority"],votes:1000-i})),source("minority",{queryAngles:["counterexample"],votes:0})];
    const r=diverseSample(input,6);expect(r).toHaveLength(6);expect(new Set(r.map(s=>s.id)).size).toBe(6);expect(r.some(s=>s.id==="minority")).toBe(true);
  });
  it("never promotes a high-vote low-signal source as representative", () => {
    const extraction={stance:"oppose" as const,claim:"主张",condition:"",quote:"公开",evidenceType:"experience" as const,qualityReason:""};
    const r=representatives([{...source("low",{votes:9999}),...extraction,quality:"low_signal"},{...source("useful"),...extraction,quality:"substantive"}] as AnalyzedSource[]);
    expect(r.map(s=>s.id)).toEqual(["useful"]);
  });
});
