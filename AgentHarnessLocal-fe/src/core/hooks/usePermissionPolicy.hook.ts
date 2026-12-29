import { useEffect, useState } from 'react';
import { readPermissionPolicy } from '../../api/chat.api';
import type { ApprovalPolicyRow } from '../../config/settings.config';

export function usePermissionPolicy(enabled: boolean) {
  const [state, setState] = useState<{ rows?: readonly ApprovalPolicyRow[]; error?: boolean }>({});

  useEffect(() => {
    if (!enabled || state.rows) return;
    let active = true;
    void readPermissionPolicy().then(
      rows => { if (active) setState({ rows }); },
      () => { if (active) setState({ error: true }); },
    );
    return () => { active = false; };
  }, [enabled, state.rows]);

  return state;
}
