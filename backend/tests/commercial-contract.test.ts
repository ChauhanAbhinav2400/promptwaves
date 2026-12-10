import {it,expect,vi,afterEach} from "vitest";
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetModules()});
it("parses the observed IndianAPI identity and stock_name historical contract",async()=>{
 vi.stubEnv("INDIAN_API_KEY","fixture-key");
 const urls:string[]=[];
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>{urls.push(url);return Response.json(url.includes("/stock?")?{companyName:"Infosys",industry:"Technology",companyProfile:{exchangeCodeNse:"INFY",isInId:"TESTONLY"},currentPrice:{NSE:"123.45"}}:{datasets:[{metric:"Price",label:"Price on NSE",values:[["2026-12-09",123.45]],meta:{is_weekly:false}}]})}));
 const {indianData}=await import("../src/providers/commercial");const data=await indianData("INFY");
 expect(data.identity.currentPrice.NSE).toBe(123.45);expect(urls[1]).toContain("stock_name=INFY");expect(data.capability).toContain("no documented");
});
it("does not accept a wrong instrument even when HTTP succeeds",async()=>{
 vi.stubEnv("INDIAN_API_KEY","fixture-key");
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({companyName:"Unrelated",industry:"Technology",companyProfile:{exchangeCodeNse:"TCS",isInId:"TESTONLY"},currentPrice:{NSE:"123.45"}})));
 const {indianData}=await import("../src/providers/commercial");await expect(indianData("INFY")).rejects.toThrow("WRONG_SYMBOL");
});
it.each([{error:"Quota exhausted"},{detail:"Endpoint not allowed"},{success:false}])("rejects successful HTTP error envelopes %j",async response=>{
 vi.stubEnv("INDIAN_API_KEY","fixture-key");vi.stubGlobal("fetch",vi.fn(async()=>Response.json(response)));
 const {providerGet}=await import("../src/providers/commercial");await expect(providerGet("indianapi","/stock?name=INFY")).rejects.toThrow("ERROR_RESPONSE");
});
it("retains raw OHLCV and normalizes BharatStock adjustment factors",async()=>{
 vi.stubEnv("BHARATSTOCK_API_KEY","fixture-key");vi.stubEnv("SEC_USER_AGENT","");
 const prices=Array.from({length:24},(_,i)=>({trade_date:new Date(Date.now()-(23-i)*86400000).toISOString().slice(0,10),open:198,high:204,low:196,close:200,volume:100,adjusted_close:100,adjustment_factor:.5}));
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>Response.json(url.includes("corporate-actions")?{data:[],pagination:{total_pages:1}}:url.includes("/prices")?{data:url.includes("/indices/")?prices.map(r=>({trade_date:r.trade_date,close:1000})):prices,pagination:{total_pages:1}}:{symbol:"INFY",isin:"TESTONLY",exchange:"NSE",company_name:"Infosys",sector:"Technology",latest_price:{trade_date:prices.at(-1)!.trade_date,close:200}})));
 const {bharatSnapshot}=await import("../src/providers/commercial");const s=await bharatSnapshot("INFY");
 expect(s.rows).toHaveLength(24);expect(s.rows[0].close).toBe(100);expect(s.ohlcv![0].close).toBe(200);expect(s.metadata!.mark).toBe(200);
});
it("keeps the latest common stock/NIFTY EOD date when the quote is newer",async()=>{
 vi.stubEnv("BHARATSTOCK_API_KEY","fixture-key");vi.stubEnv("SEC_USER_AGENT","");
 const dates=Array.from({length:24},(_,i)=>new Date(Date.now()-(24-i)*86400000).toISOString().slice(0,10));
 const prices=dates.map(trade_date=>({trade_date,open:198,high:204,low:196,close:200,volume:100,adjusted_close:200,adjustment_factor:1}));
 const quoteDate=new Date().toISOString().slice(0,10);
 vi.stubGlobal("fetch",vi.fn(async(url:string)=>Response.json(url.includes("corporate-actions")?{data:[],pagination:{total_pages:1}}:url.includes("/prices")?{data:url.includes("/indices/")?prices.slice(0,-1).map(r=>({trade_date:r.trade_date,close:1000})):prices,pagination:{total_pages:1}}:{symbol:"INFY",isin:"TESTONLY",exchange:"NSE",company_name:"Infosys",sector:"Technology",latest_price:{trade_date:quoteDate,close:203}})));
 const {bharatSnapshot}=await import("../src/providers/commercial");const s=await bharatSnapshot("INFY");
 expect(s.rows.at(-1)!.date).toBe(dates.at(-2));expect(s.metadata!.markDate).toBe(quoteDate);expect(s.metadata!.mark).toBe(203);
});
