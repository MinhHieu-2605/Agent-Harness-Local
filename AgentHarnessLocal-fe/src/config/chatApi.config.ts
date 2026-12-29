import type { ApprovalPolicyRow } from './settings.config';
import type { ProjectAnalysis } from './projectAnalysis.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chat và hoạt động công cụ do Rust quản lý ===
export interface ChatBegin {sessionId:string;requestId:string;modelId:string;thinking:boolean;sshSessionId?:string;}
export interface ChatJob {sessionId:string;requestId:string;owner:string;}
export interface CodeModeStep {
  sequence: number;
  tool: 'list_files' | 'search_files' | 'read_file' | 'write_file' | 'replace_text';
  status: 'succeeded' | 'error' | 'staged';
  path?: string;
  query?: string;
  startLine?: number;
  endLine?: number;
  count?: number;
}
export interface WebLogText { text: string; truncated: boolean }
export interface WebTrace {
  input: WebLogText;
  responses: { url: string; status: number; contentType?: string | null; body?: WebLogText | null }[];
  result?: WebLogText | null;
}
export interface AgentActivity {id:string;toolCallId:string;sessionId:string;requestId:string;status:string;preview:{name:string;executionAction?:Record<string, unknown>;executionInput?:Record<string, unknown>;startedAt?:number;finishedAt?:number;path?:string;sourcePath?:string;diff?:string;command?:string;requestSource?:string;requestSourceTruncated?:boolean;shell?:string;workingDirectory?:string;query?:string;webSource?:{url:string;title:string};webExcerpt?:{text:string;truncated:boolean;sectionId?:string|null;focusMatched?:boolean|null};webTrace?:WebTrace;steps?:CodeModeStep[];};output:string;error?:string;exitCode?:number;}
export interface PromptDocument {
  path: string;
  output: string;
  id?: string;
  status?: 'ok' | 'error';
  code?: string;
  activityId?: string;
}
// Offsets refer to the full, append-only activity list, including diagnostics.
export interface ModelStep {
  activityStart: number;
  webReminder?: {
    reason: 'route' | 'continue_read' | 'missing_source' | 'invalid_citation';
    instruction: string;
  };
  webRetry?: {
    stage: string;
    attempt: number;
    limit: number;
    stepInstruction?: string;
    totalAttempt: number;
    totalLimit: number;
    progress: Record<string, unknown>;
  };
  colabTrace?: {
    status: 'matched' | 'mismatch' | 'unconfirmed';
    sent: Record<string, unknown>;
    received: Record<string, unknown>;
    template: Record<string, unknown>;
    generation: Record<string, unknown>;
  };
  thinking?: string;
  thinkingMs?: number;
}
export interface ChatReply {modelSteps?:ModelStep[];promptDocuments?:PromptDocument[];activities?:AgentActivity[];projectAnalysis?:ProjectAnalysis;content:string;thinking?:string;thinkingMs?:number;modelId:string;modelName:string;}
export interface ChatPartial extends ChatReply {sessionId:string;requestId:string;sequence:number;thinking:string;thinkingActive?:boolean;parentMessageId?:string;}
export interface ChatApiBridge {permissionPolicy?:()=>Promise<ApprovalPolicyRow[]>;recoverableDeletions?:(sessionId:string)=>Promise<string[]>;undoDeletion?:(sessionId:string,activityId:string)=>Promise<void>;respondApproval?:(sessionId:string,requestId:string,activityId:string,allow:boolean)=>Promise<void>;begin:(request:ChatBegin)=>Promise<void>;generate:(sessionId:string,requestId:string,regenerateMessageId?:string,resumeMessageId?:string)=>Promise<ChatReply>;cancel:(sessionId:string,requestId:string)=>Promise<ChatPartial|null|undefined>;release:(sessionId:string,requestId:string)=>Promise<void>;onDelta:(callback:(partial:ChatPartial)=>void)=>()=>void;state:()=>Promise<ChatJob[]>;onChanged:(callback:(jobs:ChatJob[])=>void)=>()=>void;}
export const CHAT_ATTACHMENT_BYTES=512*1024;
export const CHAT_API_ERRORS:Readonly<Record<string,string>>={
 stream_error:'The response stream failed. The received text has been kept.',stream_incomplete:'The response stream ended unexpectedly. The received text has been kept.',
 native_only:'Open the desktop app to chat with a model.',busy:'This chat is already waiting for a model response.',cancelled:'Response stopped. You can retry the last message.',
 configuration:'Configure a valid model and API connection in Settings → Models.',session:'Could not load this chat. Reopen it and try again.',
 unsupported_format:'Unsupported API format. Use openai, openai-compatible, ollama or anthropic.',
 answer_required:'The model kept requesting tools instead of providing a final answer.',
 thinking_only:'The model stopped after thinking without answering or calling a tool.',
 incomplete_tool_batch:'The model stopped before completing its tool calls. None in this batch ran.',
 invalid_tool_arguments:'The model returned a malformed tool call. This batch was not executed.',
 invalid_response:'The model response was empty or had an invalid format.',invalid_history:'This conversation cannot be sent. Start a new chat or check the last message.',
 ssh_unavailable:'Connect to the selected SSH server before sending.',
 colab_disconnected:'Connect a Colab notebook in Settings → Models.',
 colab_memory:'Not enough Colab GPU memory. Load fewer or smaller models.',
 colab_busy:'The Colab model is busy. Try again shortly.',
 colab_needs_model:'Run the model loading cell on a Colab GPU first.',
 model_timeout:'The model request exceeded the configured wait time.',
 model_timeout_settings:'Could not load the model wait time.',
 tool_call_limit:'The tool call limit for this turn was reached. Review the completed actions before continuing.',
 colab_model_error:'Could not run the model in the Colab notebook.',
 attachments:'This file is not supported for API chat. Use UTF-8 text or code files.',context_compaction:'Could not compact chat context. Retry the message.',context_limit:'This conversation is too large. Start a new chat or remove attachments.',
 authentication:'Authentication failed. Check the API key or token.',not_found:'The API endpoint or model was not found. Check Settings → Models.',
 rate_limit:'The server rejected the request due to a rate or quota limit.',timeout:'Could not connect to the model server in time. Check the network or API settings.',
 network:'Could not reach the model server. Check the network and API settings.',redirect:'The server redirected the request. Enter the final API base URL.',
 response_too_large:'The model response exceeds the size limit.',http:'The server rejected this chat request. Check the model and API settings.',
 permission:'This window cannot send model requests.',storage:'Could not save the chat. Your message has been kept.',
 thinking:'This model does not support the selected Thinking setting. Change Thinking mode and retry.',
 agent:'The agent could not complete this operation. Review the tool status and retry.',permission_changed:'Agent permissions changed. This response was stopped; review the approval mode and retry.',
 web_citation:'The answer did not cite the page read. Continue to retry.',
 web_verification:'Could not verify the earlier claim with a source read in this turn.',
 web_research_unverified:'Could not verify the information because no suitable source was read in this turn.',
 web_resume:'The model did not open the saved source. Continue to retry.',
 code_mode_stalled:'The model kept repeating a Code Mode script with no output. Apex stopped the repeated run.',
 write_loop_stalled:'The model kept trying to rewrite the same file. Apex stopped the repeated operation.',
 approval_unavailable:'Approval is unavailable in this app. Open the native desktop app.',stale_approval:'This approval is no longer active. Wait for the current tool status.',
 undo_unavailable:'This deletion can no longer be undone.',
 undo_busy:'Wait for the model to finish before restoring this file.',
 undo_exists:'A file already exists at this path.',
 undo_failed:'Could not restore the file.',
 capacity:'Too many chats are waiting for a model. Wait or stop another response.'
};
export const CHAT_API_FALLBACK_ERROR='Could not get a model response. Your message has been kept.';

export const CHAT_STREAM_IDLE_MS = 20_000;
