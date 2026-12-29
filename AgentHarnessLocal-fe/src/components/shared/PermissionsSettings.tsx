// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hiển thị chế độ và ma trận quyền trong dự án ===
import {useId} from 'react';
import {APPROVAL_OPTIONS} from '../../config/chat.config';
import type {ApprovalMode} from '../../config/chat.config';
import type {ApprovalPolicyRow} from '../../config/settings.config';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Cài đặt chỉ nhận giá trị mặc định cho chat mới ===
interface Props {
  value: ApprovalMode;
  ready: boolean;
  error: string;
  policyRows?: readonly ApprovalPolicyRow[];
  policyError?: boolean;
  onChange: (mode: ApprovalMode) => void;
}

const MODE_HEADINGS = {
  ask: {label: 'Ask first', icon: 'shield'},
  assisted: {label: 'Assist with approval', icon: 'sparkles'},
  full: {label: 'Full permissions', icon: 'warning'},
} as const;

const STATUS_STYLE = {
  allow: {label: 'Allowed', tone: 'allowed', icon: 'check'},
  approvalRequired: {label: 'Needs approval', tone: 'approval', icon: 'shield'},
  deny: {label: 'Blocked', tone: 'blocked', icon: 'close'},
} as const;

export function PermissionsSettings({value, ready, error, policyRows, policyError, onChange}: Props) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhóm radio và tiêu đề bảng dùng ID riêng ===
  const id = useId();
  const t = useTranslation();

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: So sánh từng hành động giữa ba chế độ ===
  return <div className="permission-settings">
    <fieldset className="appearance-fieldset" disabled={!ready}>
      <legend>{t('Default approval mode for new chats')}</legend>
      <div className="frame-rate-options permission-options">
        {APPROVAL_OPTIONS.map(({id: mode, label}) => <label className="frame-rate-option" key={mode} data-approval-mode={mode}>
          <span><input type="radio" name={`${id}-approval`} value={mode} checked={mode === value} onChange={() => onChange(mode)} />
            <strong>{t(label)}</strong></span>
        </label>)}
      </div>
    </fieldset>
    {!ready && <p role="status">{t('Loading preferences…')}</p>}
    {error && <p className="ui-field-error" role="alert">{t(error)}</p>}
    <section className="permission-comparison" aria-labelledby={`${id}-policy`}>
      <h2 id={`${id}-policy`}>{t('What the agent can do')}</h2>
      {!policyRows && <p role={policyError ? 'alert' : 'status'}>{t(policyError ? 'Could not load the approval policy.' : 'Loading approval policy…')}</p>}
      {policyRows && <div className="permission-table-scroll" role="region" aria-labelledby={`${id}-policy`} tabIndex={0}>
        <table className="permission-table" aria-labelledby={`${id}-policy`}>
          <colgroup><col className="permission-action-col" /><col span={3} /></colgroup>
          <thead>
            <tr>
              <th scope="col">{t('Actions')}</th>
              {APPROVAL_OPTIONS.map(({id: mode, label}) => <th scope="col" key={mode} data-selected={mode === value || undefined} aria-label={t(label)}>
                <span className="permission-mode-heading" data-tooltip={t(label)}><Icon name={MODE_HEADINGS[mode].icon} />{t(MODE_HEADINGS[mode].label)}</span>
              </th>)}
            </tr>
          </thead>
          <tbody>
            {policyRows.map(row => <tr key={row.id}>
              <th scope="row">{t(row.action)}</th>
              {APPROVAL_OPTIONS.map(({id: mode}) => {
                const status = STATUS_STYLE[row[mode]];
                return <td key={mode} data-selected={mode === value || undefined}>
                  <span className="permission-status" data-tone={status.tone}><Icon name={status.icon} />{t(status.label)}</span>
                </td>;
              })}
            </tr>)}
          </tbody>
        </table>
      </div>}
    </section>
  </div>;
}
