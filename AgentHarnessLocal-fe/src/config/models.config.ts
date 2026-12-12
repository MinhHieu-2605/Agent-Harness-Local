// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Kết nối server độc lập với vị trí chạy ứng dụng ===
export type ModelProtocol=string;
export type ModelAuth='none'|'bearer'|'api-key';
export interface ModelConnection {id:string;name:string;location:'self-hosted'|'cloud';protocol:ModelProtocol;baseUrl:string;auth:ModelAuth;apiKey:string;}
export interface ConfiguredModel {id:string;connectionId:string;modelId:string;name:string;thinking:boolean;}
export interface ModelCatalog {connections:ModelConnection[];models:ConfiguredModel[];defaultModelId:string|null;}
export const EMPTY_MODEL_CATALOG:ModelCatalog={connections:[],models:[],defaultModelId:null};
export const MODEL_STORAGE_KEY='apex-local:model-catalog';
export const MAX_MODEL_CONNECTIONS=100;
export const MAX_CONFIGURED_MODELS=500;
export const MODEL_FIELD_LIMIT=200;
export const API_URL_LIMIT=2048;
export const API_KEY_LIMIT=8192;
export const MODEL_PROTOCOLS=[{value:'openai',label:'OpenAI-compatible'},{value:'ollama',label:'Ollama'},{value:'anthropic',label:'Anthropic'}] as const;
export const MODEL_LOCATIONS=[{value:'self-hosted',label:'Local / self-hosted'},{value:'cloud',label:'Cloud'}] as const;
export const MODEL_AUTH_OPTIONS=[{value:'none',label:'No authentication'},{value:'bearer',label:'Bearer token'},{value:'api-key',label:'API key header'}] as const;
export const NEW_MODEL_CONNECTION:Omit<ModelConnection,'id'>={name:'',location:'self-hosted',protocol:'openai',baseUrl:'',auth:'none',apiKey:''};

// Chỉ hai phép thử kết nối; không có prompt chat hoặc vòng lặp agent trong hợp đồng này.
export interface ModelProbeRequest {connection:ModelConnection;modelId:string;}
export interface ModelProbeResult {latencyMs:number;modelId?:string;}
export type TestConnection=(connection:ModelConnection)=>Promise<ModelProbeResult>;
export type TestModel=(request:ModelProbeRequest)=>Promise<ModelProbeResult>;
export const MODEL_PROBE_ERRORS:Readonly<Record<string,string>>={
 unsupported_format:'Unsupported API format. Use openai, openai-compatible, ollama or anthropic.',
 invalid_config:'Enter a valid HTTP or HTTPS base URL without credentials, query or fragment.',
 invalid_auth:'Enter a valid API key or token.',
 invalid_model:'Enter the exact model ID served by this API.',
 authentication:'Authentication failed. Check the API key or token.',
 not_found:'The API endpoint or model was not found. Check the base URL, API format and model ID.',
 rate_limit:'The server rejected the request due to a rate or quota limit.',
 timeout:'The model connection test timed out.',
 network:'Could not reach the model server. Check the address, network and TLS certificate.',
 redirect:'The server redirected the request. Enter the final API base URL.',
 invalid_response:'The server did not return a valid model API response.',
 response_too_large:'The server response exceeds the connection test limit.',
 busy:'Another model connection test is still running. Try again shortly.',
 native_only:'Open the desktop app to test model connections.',
 permission:'This window cannot test model connections.',
 http:'The server rejected the connection test.'
};
export const MODEL_PROBE_FALLBACK_ERROR='Could not complete the model connection test.';
