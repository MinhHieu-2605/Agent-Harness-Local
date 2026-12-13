// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ma trận tĩnh, không phân loại shell theo chuỗi hoặc tin model tự duyệt ===
use super::{
    scope::{Scope, Stamp},
    Action, ApprovalMode, Decision,
};
use crate::config::AGENT_BOX_LANGUAGES;
fn digest(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}
pub(super) fn evaluate(scope: &Scope, action: &Action) -> (Decision, &'static str, Vec<Stamp>) {
    let stamps = match scope.path_stamps(action) {
        Ok(stamps) => stamps,
        Err(_) => return (Decision::Deny, "outside_or_protected_scope", vec![]),
    };
    let decision = match action {
        Action::Read { .. } | Action::List { .. } | Action::Search { .. } => Decision::Allow,
        Action::CodeMode { code_sha256 } => {
            if digest(code_sha256) { Decision::Allow } else { Decision::Deny }
        }
        Action::Write { content_sha256, .. } if !digest(content_sha256) => Decision::Deny,
        Action::Write { .. } | Action::Copy { .. } | Action::CreateDirectory { .. } => {
            if scope.mode == ApprovalMode::Ask {
                Decision::ApprovalRequired
            } else {
                Decision::Allow
            }
        }
        Action::Delete { .. } => {
            if scope.mode == ApprovalMode::Full {
                Decision::Allow
            } else {
                Decision::ApprovalRequired
            }
        }
        Action::RunSandbox {
            language,
            code_sha256,
        } => {
            if !AGENT_BOX_LANGUAGES.contains(&language.as_str()) || !digest(code_sha256) {
                Decision::Deny
            } else if scope.mode == ApprovalMode::Ask {
                Decision::ApprovalRequired
            } else {
                Decision::Allow
            }
        }
        Action::HostCommand { .. } | Action::Network { .. } => Decision::Deny,
    };
    let reason = match decision {
        Decision::Allow => "within_scope",
        Decision::ApprovalRequired => "explicit_approval_required",
        Decision::Deny => "unsupported_or_blocked_action",
    };
    (decision, reason, stamps)
}
