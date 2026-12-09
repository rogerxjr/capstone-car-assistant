import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function startLocalModel() {
  const executable = fileURLToPath(new URL('./.runtime/llama/llama-server.exe',import.meta.url));
  const weights = fileURLToPath(new URL('./.runtime/qwen2.5-1.5b-instruct-q4_k_m.gguf',import.meta.url));
  if (process.env.CAPSTONE_TEST || process.env.CAPSTONE_OFFLINE || process.env.OPENROUTER_API_KEY || process.env.GROQ_API_KEY ||
      process.env.CAPSTONE_LOCAL_MODEL_URL || !existsSync(executable) || !existsSync(weights)) return null;

  const port = process.env.CAPSTONE_MODEL_PORT || '8781';
  const host = 'http://127.0.0.1:'+port;
  process.env.CAPSTONE_LOCAL_MODEL_URL = host+'/v1/chat/completions';
  const child = spawn(executable,['--model',weights,'--alias','Qwen2.5-1.5B-Instruct','--host','127.0.0.1',
    '--port',port,'--ctx-size','3072','--parallel','1','--threads','6','--n-gpu-layers','0'],{windowsHide:true,stdio:'ignore'});
  child.once('error',error=>console.warn('本地模型启动失败：'+error.message));
  child.once('exit',code=>{ if (code) console.warn('本地模型退出，代码 '+code); });
  process.once('exit',()=>child.kill());
  return { health:host+'/health', child };
}

export async function waitForLocalModel(runtime) {
  if (!runtime) return;
  const until = Date.now()+40000;
  while (runtime.child.exitCode===null && Date.now()<until) {
    try {
      if ((await fetch(runtime.health,{signal:AbortSignal.timeout(600)})).ok) return;
    } catch {}
    await new Promise(resolve=>setTimeout(resolve,400));
  }
  throw Error('本地模型尚未就绪。');
}
