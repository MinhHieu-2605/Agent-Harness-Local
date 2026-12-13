// Decode assembled bytes once: native chunks can split a UTF-8 character or escape sequence.
export function codeRunTranscript(bytes:Uint8Array):string{
 return new TextDecoder().decode(bytes)
  .replace(/\x1b\][\s\S]*?(?:\x07|\x1b\\|$)/g,'')
  .replace(/\x1b[P^_][\s\S]*?(?:\x1b\\|$)/g,'')
  .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g,'')
  .replace(/\x1b[ -/]*[@-~]/g,'')
  .replace(/\r\n/g,'\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g,'');
}
