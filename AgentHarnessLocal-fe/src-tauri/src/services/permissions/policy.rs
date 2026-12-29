// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Ma trận tĩnh, không phân loại shell theo chuỗi hoặc tin model tự duyệt ===
use super::{
    scope::{Scope, Stamp},
    Action, ApprovalMode, Decision,
};
use crate::config::AGENT_BOX_LANGUAGES;
#[derive(Clone, Copy)]
enum Rule {
    Read,
    Write,
    Delete,
    Sandbox,
    SshCommand,
    OutsideScope,
}

impl Rule {
    fn decision(self, mode: ApprovalMode) -> Decision {
        match self {
            Self::Read => Decision::Allow,
            Self::Write | Self::Sandbox if mode != ApprovalMode::Ask => Decision::Allow,
            Self::Delete | Self::SshCommand if mode == ApprovalMode::Full => Decision::Allow,
            Self::OutsideScope => Decision::Deny,
            _ => Decision::ApprovalRequired,
        }
    }
}

pub(crate) fn ssh_command_decision(mode: ApprovalMode) -> Decision {
    Rule::SshCommand.decision(mode)
}

#[derive(serde::Serialize)]
pub(crate) struct PolicyRow {
    id: &'static str,
    action: &'static str,
    ask: Decision,
    assisted: Decision,
    full: Decision,
}

pub(crate) fn policy_rows() -> Vec<PolicyRow> {
    [
        ("read", "Read, list and search project files", Rule::Read),
        ("write", "Create folders, create and edit files", Rule::Write),
        ("delete", "Delete files", Rule::Delete),
        ("sandbox", "Run commands in the offline box", Rule::Sandbox),
        ("sshCommand", "Run commands on the selected SSH server (Code Mode)", Rule::SshCommand),
        ("outsideScope", "Access outside the project, host shell or network", Rule::OutsideScope),
    ]
    .into_iter()
    .map(|(id, action, rule)| PolicyRow {
        id,
        action,
        ask: rule.decision(ApprovalMode::Ask),
        assisted: rule.decision(ApprovalMode::Assisted),
        full: rule.decision(ApprovalMode::Full),
    })
    .collect()
}

fn digest(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}
pub(super) fn evaluate(scope: &Scope, action: &Action) -> (Decision, &'static str, Vec<Stamp>) {
    let stamps = match scope.path_stamps(action) {
        Ok(stamps) => stamps,
        Err(reason) => return (Decision::Deny, reason, vec![]),
    };
    let decision = match action {
        Action::Read { .. } | Action::List { .. } | Action::Search { .. } =>
            Rule::Read.decision(scope.mode),
        Action::CodeMode { code_sha256 } if digest(code_sha256) => Rule::Read.decision(scope.mode),
        Action::CodeMode { .. } => Decision::Deny,
        Action::Write { content_sha256, .. } if !digest(content_sha256) => Decision::Deny,
        Action::Write { .. } | Action::Copy { .. } | Action::CreateDirectory { .. } =>
            Rule::Write.decision(scope.mode),
        Action::Delete { .. } => Rule::Delete.decision(scope.mode),
        Action::RunSandbox { language, code_sha256 }
            if AGENT_BOX_LANGUAGES.contains(&language.as_str()) && digest(code_sha256) =>
            Rule::Sandbox.decision(scope.mode),
        Action::RunSandbox { .. } => Decision::Deny,
        Action::SshCommand { .. } => ssh_command_decision(scope.mode),
        Action::HostCommand { .. } | Action::Network { .. } => Rule::OutsideScope.decision(scope.mode),
    };
    let reason = match decision {
        Decision::Allow => "within_scope",
        Decision::ApprovalRequired => "explicit_approval_required",
        Decision::Deny => "unsupported_or_blocked_action",
    };
    (decision, reason, stamps)
}
