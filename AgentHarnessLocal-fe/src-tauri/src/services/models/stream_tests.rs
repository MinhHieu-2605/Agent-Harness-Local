use super::{stream_decoder::StreamDecoder,types::Protocol};
#[test]
fn sse_utf8_can_be_split_at_every_byte_and_text_arrives_before_done(){
 let wire="data: {\"choices\":[{\"delta\":{\"content\":\"Xin chào 🌍\"}}]}\r\n\r\ndata: [DONE]\r\n\r\n";
 let mut decoder=StreamDecoder::new(Protocol::OpenAi);let mut received=String::new();let cut=wire.find("data: [DONE]").unwrap();for byte in &wire.as_bytes()[..cut]{decoder.feed(&[*byte],&mut |delta|received.push_str(&delta.content)).unwrap();}assert_eq!(received,"Xin chào 🌍");decoder.feed(&wire.as_bytes()[cut..],&mut |_|{}).unwrap();assert_eq!(decoder.finish(&mut |_|{}).unwrap().0,"Xin chào 🌍");
}
#[test]
fn ollama_ndjson_and_anthropic_sse_parse_thinking_and_completion(){
 for(protocol,wire)in [(Protocol::Ollama,"{\"message\":{\"thinking\":\"thought\"},\"done\":false}\n{\"message\":{\"content\":\"Answer\"},\"done\":true}\n"),(Protocol::Anthropic,"event: ping\ndata: {\"type\":\"ping\"}\n\nevent: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"thought\"}}\n\nevent: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"Answer\"}}\n\nevent: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")]{let mut decoder=StreamDecoder::new(protocol);let mut fragments=Vec::new();for part in wire.as_bytes().chunks(7){decoder.feed(part,&mut |delta|fragments.push(delta)).unwrap();}let(content,thinking)=decoder.finish(&mut |_|{}).unwrap();assert_eq!(content,"Answer");assert_eq!(thinking,"thought");assert_eq!(fragments.len(),2);}
}
#[test]
fn truncated_or_error_stream_never_reports_success_and_keeps_already_delivered_text(){
 let mut decoder=StreamDecoder::new(Protocol::OpenAi);let mut received=String::new();decoder.feed(b"data: {\"choices\":[{\"delta\":{\"content\":\"Partial\"}}]}\n\n",&mut |delta|received.push_str(&delta.content)).unwrap();assert_eq!(decoder.finish(&mut |_|{}).unwrap_err().code,"stream_incomplete");assert_eq!(received,"Partial");
 let mut decoder=StreamDecoder::new(Protocol::Anthropic);assert_eq!(decoder.feed(b"data: {\"type\":\"error\",\"error\":{\"message\":\"SECRET\"}}\n\n",&mut |_|{}).unwrap_err().code,"stream_error");
}
