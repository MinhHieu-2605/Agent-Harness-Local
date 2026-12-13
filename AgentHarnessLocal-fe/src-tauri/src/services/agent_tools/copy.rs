// Copy stays inside the saved project. Only the native UI receives an optional text diff.
use super::*;
use files::CopyStamp;
use std::io::{Read, Write};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CopyArgs {
    source: String,
    destination: String,
}

pub(super) struct CopyPlan {
    source: Target,
    stamp: CopyStamp,
}

pub(super) fn prepare(
    store: &Store,
    gate: &PermissionGate,
    session: &str,
    call: &ToolCall,
) -> Result<ToolPlan, String> {
    let args: CopyArgs = serde_json::from_value(call.arguments.clone())
        .map_err(|error| format!("Invalid tool arguments: {error}"))?;
    let (root, private) = gate.context(store, session)?;
    let project = root.as_deref().ok_or("No project scope")?;
    let source = Target::open(project, &args.source, &private, false)?;
    let destination = Target::open(project, &args.destination, &private, false)?;
    let baseline = destination.copy_destination()?;
    let (_, stamp) = source.open_copy_source()?;
    let preview_diff = (stamp.length <= AGENT_LOOKUP_OUTPUT_BYTES as u64)
        .then(|| source.read().ok())
        .flatten()
        .map(|text| diff(&args.destination, "", &text));
    let copy = CopyPlan { source, stamp };
    copy.unchanged()?;
    Ok(ToolPlan {
        action: Action::Copy {
            source: args.source.clone(),
            destination: args.destination.clone(),
        },
        preview: ToolPreview {
            name: call.name.clone(),
            path: Some(args.destination),
            source_path: Some(args.source),
            diff: preview_diff,
            ..ToolPreview::default()
        },
        root,
        private,
        session: session.into(),
        target: Some(destination),
        baseline: Some(baseline),
        payload: Payload::Copy(copy),
    })
}

impl CopyPlan {
    fn unchanged(&self) -> Result<fs::File, String> {
        let (file, current) = self.source.open_copy_source()?;
        if current != self.stamp {
            return Err("Copy source changed after preview; request approval again".into());
        }
        Ok(file)
    }

    pub(super) fn execute(
        self,
        target: &Target,
        baseline: &Baseline,
        destination: &str,
        cancel: &AtomicBool,
    ) -> Result<ToolResult, String> {
        target.copy_destination()?;
        let mut source = self.unchanged()?.take(self.stamp.length);
        let mut bytes_copied = 0;
        target.write_contents(baseline, Some(self.stamp.mode), |file| {
            let mut chunk = [0; 64 * 1024];
            loop {
                if cancel.load(Ordering::Acquire) {
                    return Err("Agent stopped".into());
                }
                let count = source.read(&mut chunk).map_err(|error| error.to_string())?;
                if count == 0 {
                    break;
                }
                file.write_all(&chunk[..count])
                    .map_err(|error| error.to_string())?;
                bytes_copied += count as u64;
            }
            self.unchanged()?;
            if bytes_copied != self.stamp.length {
                return Err("Copy source changed while copying".into());
            }
            target.copy_destination()?;
            Ok(())
        })?;
        Ok(ToolResult {
            output: serde_json::json!({ "destination": destination, "bytesCopied": bytes_copied })
                .to_string(),
            exit_code: None,
        })
    }
}
