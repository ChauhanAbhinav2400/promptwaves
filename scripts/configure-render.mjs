import {writeFileSync} from "node:fs";
const vars={
NODE_ENV:"development",MARKET_DISK_CACHE:"true",PORT:"5173",HOST:"127.0.0.1",DATA_DIR:".data",
AI_PROVIDER_ORDER:"groq,openrouter,gemini",AI_FREE_ONLY:"true",
GROQ_API_KEY:"",GROQ_MODEL:"openai/gpt-oss-120b",GROQ_FAST_MODEL:"openai/gpt-oss-20b",GROQ_FREE_TIER_CONFIRMED:"false",GROQ_RPM:"30",GROQ_TPM:"8000",GROQ_CONCURRENCY:"2",
GEMINI_API_KEY:"",GEMINI_MODEL:"gemini-3.8-flash",GEMINI_FREE_TIER_CONFIRMED:"false",GEMINI_RPM:"5",GEMINI_TPM:"15000",GEMINI_CONCURRENCY:"2",
OPENROUTER_API_KEY:"",OPENROUTER_MODEL:"nvidia/nemotron-3.5-super-vl:free",OPENROUTER_RPM:"5",OPENROUTER_TPM:"15000",OPENROUTER_CONCURRENCY:"1",
AI_REQUEST_TIMEOUT_MS:"30000",AI_PROVIDER_TIMEOUT_MS:"35000",AI_DEADLINE_MS:"150000",AI_QUEUE_WAIT_MS:"130000",AI_COOLDOWN_MS:"60000",
MONGODB_URI:"",JUDGE_ACCESS_CODE:"",COOKIE_SECURE:"false",
MARKET_DATA_PROVIDER:"auto",MARKET_DATA_PROVIDER_ORDER:"bharatstock,indianapi",
INDIAN_API_KEY:"",INDIAN_API_BASE_URL:"https://stock.indianapi.in",INDIAN_API_USAGE_CONFIRMED:"false",INDIANAPI_DAILY_LIMIT:"50",
BHARATSTOCK_API_KEY:"",BHARATSTOCK_BASE_URL:"https://bharatstockapi.com",BHARATSTOCK_USAGE_CONFIRMED:"false",BHARATSTOCK_DAILY_LIMIT:"50",
MARKET_CACHE_MS:"900000",MARKET_CACHE_MAX_MS:"86400000",NSE_LICENSE_CONFIRMED:"false",AUTHORIZED_FEED_URL:"",FEED_TOKEN:"",
TAVILY_API_KEY:"",INVESTIGATION_MAX_DOCUMENTS:"5",SEC_USER_AGENT:"",
MAX_POSITION_WEIGHT:"0.15",MAX_SECTOR_WEIGHT:"0.30",MIN_CASH_WEIGHT:"0.10",MAX_DRAWDOWN:"0.10"};
writeFileSync(".env.example","# Server-only template. Blank secrets; usage assertions remain false until established.\n# A configured key does not establish rights. The UI offers isolated synthetic simulation.\n# GROQ_FAST_MODEL is reserved; it is not selected before accuracy evaluation.\n"+Object.entries(vars).map(([k,v])=>k+"="+v).join("\n")+"\n");
const secrets=new Set(["GROQ_API_KEY","GEMINI_API_KEY","OPENROUTER_API_KEY","MONGODB_URI","JUDGE_ACCESS_CODE","INDIAN_API_KEY","BHARATSTOCK_API_KEY","TAVILY_API_KEY","SEC_USER_AGENT"]);
const render=Object.entries(vars).filter(([k])=>!["PORT","AUTHORIZED_FEED_URL","FEED_TOKEN","DATA_DIR"].includes(k)).map(([k,v])=>"      - key: "+k+"\n"+(secrets.has(k)?"        sync: false":"        value: "+JSON.stringify(k==="NODE_ENV"?"production":k==="HOST"?"0.0.0.0":k==="COOKIE_SECURE"?"true":v))).join("\n");
writeFileSync("render.yaml","services:\n  - type: web\n    name: signalcourt\n    runtime: docker\n    plan: free\n    healthCheckPath: /api/health\n    envVars:\n"+render+"\n");
console.log("Wrote secret-free environment template and Render Blueprint");
