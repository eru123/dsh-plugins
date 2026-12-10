window.__ModuleLoader__.load({
  id: '@local/dsh-github-connector',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const h = React.createElement;
    const ns = 'local.githubConnector';
    const slot = 'conversation.composer.dock';
    const route = 'api/local.github-profiles';
    const idPattern = /^[a-z0-9][a-z0-9_-]{0,47}$/;
    const en = {
      profile: 'GitHub profile', none: 'No profile', noneHint: 'Connector commands run without GitHub credentials', loading: 'Loading…', unavailable: 'Unavailable',
      manage: 'Manage GitHub profiles', manageShort: 'Manage profiles…', retry: 'Retry', switchProfile: 'Switch GitHub profile',
      deniedHost: 'DSH refused the request. Reload the page and try again.', unavailableHost: 'Could not read profiles. Check the connector directory on the DSH host.',
      network: 'Cannot reach the DSH host.', badResponse: 'The DSH host returned an unexpected response.', requestFailed: 'The request failed.',
      scoped: 'Connector commands only', restriction: 'Only connector commands use this profile. Ordinary Git commands do not.',
      setUp: 'Set up GitHub', popTitle: 'GitHub profile for this session', nowUsing: 'Now using', cleared: 'No GitHub profile in this session', undo: 'Undo',
      switching: 'Switching…', sheetSub: 'For this session · connector commands only',
      // Profiles list
      title: 'GitHub profiles', subtitle: 'Used by connector commands for git push, pull requests and API calls in this session.', close: 'Close',
      applied: 'Changes apply immediately', missing: 'This profile no longer exists on the DSH host.',
      more: 'More actions for', copyKey: 'Copy public key', viewGithub: 'View on GitHub', remove: 'Remove…',
      removeProfile: 'Remove', removeHint: 'The saved credential is deleted from the DSH host. Revoke it on GitHub too.', confirmRemove: 'Remove profile', cancel: 'Cancel',
      add: 'Add profile',
      emptyTitle: 'No profiles yet', emptyDesc: 'Add a GitHub account, then use it from this session.', addFirst: 'Sign in with GitHub',
      typePat: 'Token', typeSsh: 'SSH key', typeDevice: 'Browser sign-in',
      // Add profile
      addTitle: 'Add GitHub profile', addSubtitle: 'Name the profile, then choose how to connect.', back: 'Back',
      method: 'How do you want to connect?', mDevice: 'Browser', mPat: 'Token', mSsh: 'SSH key', recommended: 'Recommended',
      name: 'Profile name', nameHint: 'Lowercase letters, digits, hyphens or underscores. Up to 48 characters.', nameTaken: 'A profile with this name already exists.',
      token: 'Fine-grained personal access token', tokenPlaceholder: 'Paste your token', showToken: 'Show token', hideToken: 'Hide token', createToken: 'Create one on GitHub',
      saveToken: 'Save token', patTip: 'Stored encrypted on the DSH host. Give it only the access it needs.',
      generate: 'Generate key', publicKey: 'Public key', copy: 'Copy', copyCode: 'Copy code', copied: 'Copied', addKey: 'Add it on GitHub',
      sshTip: 'On GitHub, choose Authentication Key and paste the public key. The private key never leaves the DSH host.', finish: 'Done',
      start: 'Start sign-in', code: 'Your one-time code', openGithub: 'Open github.com/login/device', waiting: 'Waiting for you to approve on GitHub…', expiresIn: 'Code expires in', cancelSignIn: 'Cancel sign-in',
      step1: 'Copy the code and open GitHub.', step2: 'Paste the code and approve access.', step3: 'Come back here. This page updates by itself.',
      deviceTip: 'GitHub shows the GitHub CLI app. Approve it to continue. You can cancel any time.',
      added: 'Profile added', addedAs: 'Signed in as', useNow: 'Use in this session', backToList: 'Back to profiles',
      denied: 'The sign-in was cancelled on GitHub.', expired: 'The code expired. Start again.', exists: 'A profile with this name already exists.',
      'bad-token': 'GitHub rejected this token. Check it and try again.', github: 'The DSH host could not reach GitHub.',
      'bad-name': 'Use 1 to 48 lowercase letters, digits, hyphens or underscores.', 'bad-request': 'Check the name and token, then try again.',
      'not-found': 'The sign-in is no longer active. Start again.', error: 'The sign-in failed. Start again.', again: 'Start again',
    };
    const zh = {
      profile: 'GitHub 配置', none: '不使用配置', noneHint: '连接器命令将不带 GitHub 凭据运行', loading: '加载中…', unavailable: '不可用',
      manage: '管理 GitHub 配置', manageShort: '管理配置…', retry: '重试', switchProfile: '切换 GitHub 配置',
      deniedHost: 'DSH 拒绝了请求。请刷新页面后重试。', unavailableHost: '无法读取配置。请检查 DSH 主机上的连接器目录。',
      network: '无法连接 DSH 主机。', badResponse: 'DSH 主机返回了意外的响应。', requestFailed: '请求失败。',
      scoped: '仅限连接器命令', restriction: '只有连接器命令使用此配置。普通 Git 命令不会使用。',
      setUp: '设置 GitHub', popTitle: '当前会话的 GitHub 配置', nowUsing: '已切换到', cleared: '当前会话不使用 GitHub 配置', undo: '撤销',
      switching: '正在切换…', sheetSub: '当前会话 · 仅限连接器命令',
      title: 'GitHub 配置', subtitle: '当前会话中，连接器命令使用它进行 git push、拉取请求和 API 调用。', close: '关闭',
      applied: '更改立即生效', missing: 'DSH 主机上已不存在此配置。',
      more: '更多操作：', copyKey: '复制公钥', viewGithub: '在 GitHub 上查看', remove: '移除…',
      removeProfile: '移除', removeHint: '这会删除 DSH 主机上保存的凭据。也请在 GitHub 上撤销它。', confirmRemove: '移除配置', cancel: '取消',
      add: '添加配置',
      emptyTitle: '尚无配置', emptyDesc: '添加 GitHub 账户后，即可在当前会话中使用。', addFirst: '使用 GitHub 登录',
      typePat: '令牌', typeSsh: 'SSH 密钥', typeDevice: '浏览器登录',
      addTitle: '添加 GitHub 配置', addSubtitle: '为配置命名，然后选择连接方式。', back: '返回',
      method: '选择连接方式', mDevice: '浏览器', mPat: '令牌', mSsh: 'SSH 密钥', recommended: '推荐',
      name: '配置名称', nameHint: '小写字母、数字、连字符或下划线，最多 48 个字符。', nameTaken: '已存在同名配置。',
      token: '细粒度个人访问令牌', tokenPlaceholder: '粘贴令牌', showToken: '显示令牌', hideToken: '隐藏令牌', createToken: '在 GitHub 上创建',
      saveToken: '保存令牌', patTip: '在 DSH 主机上加密保存。请只授予所需的权限。',
      generate: '生成密钥', publicKey: '公钥', copy: '复制', copyCode: '复制代码', copied: '已复制', addKey: '在 GitHub 上添加',
      sshTip: '在 GitHub 上选择 Authentication Key 并粘贴公钥。私钥不会离开 DSH 主机。', finish: '完成',
      start: '开始登录', code: '一次性代码', openGithub: '打开 github.com/login/device', waiting: '等待您在 GitHub 上批准…', expiresIn: '代码剩余时间', cancelSignIn: '取消登录',
      step1: '复制代码并打开 GitHub。', step2: '粘贴代码并批准访问。', step3: '回到这里，页面会自动更新。',
      deviceTip: 'GitHub 会显示 GitHub CLI 应用。批准后即可继续。您可以随时取消。',
      added: '已添加配置', addedAs: '已登录：', useNow: '在当前会话中使用', backToList: '返回配置列表',
      denied: '登录已在 GitHub 上取消。', expired: '代码已过期。请重新开始。', exists: '已存在同名配置。',
      'bad-token': 'GitHub 拒绝了此令牌。请检查后重试。', github: 'DSH 主机无法访问 GitHub。',
      'bad-name': '请使用 1 到 48 个小写字母、数字、连字符或下划线。', 'bad-request': '请检查名称和令牌，然后重试。',
      'not-found': '此登录已失效。请重新开始。', error: '登录失败。请重新开始。', again: '重新开始',
    };
    const fail = key => ({ key });
    const post = body => ({ method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });

    // Every color is a host theme token, so the UI follows the dark or light setting.
    // Only the dimming overlays use literal colors: the dialog backdrop does not inherit CSS variables,
    // and the mobile sheets share its rule so both dim the page the same way.
    const css = `
.lghc>dialog[open]{display:flex;flex-direction:column}
.lghc>dialog::backdrop,.lghc-scrim{background:rgba(0,0,0,.4)}
body[data-ds-dark-theme] .lghc>dialog::backdrop,body[data-ds-dark-theme] .lghc-scrim{background:rgba(0,0,0,.62)}
.lghc *{box-sizing:border-box}
.lghc-dlg{width:min(36rem,94vw);max-height:min(44rem,88vh);padding:0;overflow:hidden;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent);font-family:inherit;font-size:calc(13px + var(--dsh-content-font-delta,0px));line-height:1.5;white-space:normal}
.lghc-title:focus{outline:none}
.lghc-head{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.lghc-head-text{flex:1;min-width:0}
.lghc-title{margin:0;font-size:var(--dsw-font-m-18-font-size,16px);font-weight:600;line-height:1.3}
.lghc-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:calc(12px + var(--dsh-content-font-delta-secondary,0px))}
.lghc-body{flex:1 1 auto;min-height:0;overflow:auto;padding:16px 18px 18px;animation:lghc-in .16s ease-out}
.lghc-body-list{padding:8px 10px}
.lghc-foot{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid var(--dsw-alias-border-l1);flex:none}
.lghc-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:500;text-decoration:none;cursor:pointer;white-space:nowrap;transition:background-color .12s,border-color .12s,transform .08s}
.lghc-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lghc-btn:active{transform:scale(.98)}
.lghc-btn:disabled{opacity:.45;cursor:not-allowed;transform:none}
.lghc :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.lghc-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-on-color)}
.lghc-btn-primary:hover{background:var(--dsw-alias-button-primary-hover)}
.lghc-btn-ghost{border-color:transparent}
.lghc-btn-danger{background:var(--dsw-alias-state-error-primary);border-color:transparent;color:var(--dsw-alias-label-on-color)}
.lghc-btn-danger:hover{background:var(--dsw-alias-state-error-primary);opacity:.9}
.lghc-btn-icon{width:30px;padding:0}
.lghc-btn-sm{height:26px;padding:0 10px;font-size:calc(12px + var(--dsh-content-font-delta-secondary,0px))}
.lghc-link{color:var(--dsw-alias-link);text-decoration:none;font:inherit;cursor:pointer}
.lghc-link:hover{text-decoration:underline}
.lghc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lghc-avatar{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:32px;height:32px;overflow:hidden;border-radius:50%;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-weight:600;font-size:13px;text-transform:uppercase}
.lghc-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lghc-avatar-sm{width:20px;height:20px;font-size:10px}
.lghc-avatar-xs{width:16px;height:16px;font-size:9px}
.lghc-avatar-none{background:transparent;border:1.5px dashed var(--dsw-alias-border-l3);color:var(--dsw-alias-label-tertiary)}
.lghc-name{font-weight:600;overflow-wrap:anywhere}
.lghc-meta{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;color:var(--dsw-alias-label-tertiary);font-size:calc(12px + var(--dsh-content-font-delta-secondary,0px));overflow-wrap:anywhere}
.lghc-dot{width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-label-tertiary);flex:none}
.lghc-warn{display:inline-flex;align-items:center;gap:4px;color:var(--dsw-alias-state-warn-label);font-weight:500}
.lghc-list{display:grid;gap:2px}
.lghc-item{position:relative;display:flex;align-items:center;gap:4px;border:1px solid transparent;border-radius:var(--dsw-radius-lg);transition:background-color .12s,border-color .12s}
.lghc-item:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lghc-item-selected,.lghc-item-selected:hover{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l2)}
.lghc-pick{display:flex;align-items:center;gap:12px;flex:1;min-width:0;padding:10px 12px;border:0;border-radius:var(--dsw-radius-lg);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.lghc-pick-text{flex:1;min-width:0;display:grid;gap:1px}
.lghc-radio{display:inline-flex;flex:none;width:16px;height:16px;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l3);transition:border-width .12s,border-color .12s}
[aria-checked=true]>.lghc-radio{border:5px solid var(--dsw-alias-button-primary-fill)}
.lghc-kebab{margin-right:8px;color:var(--dsw-alias-label-tertiary)}
.lghc-kebab[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.lghc-menu{position:fixed;z-index:60;min-width:12rem;padding:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:calc(13px + var(--dsh-content-font-delta,0px));animation:lghc-in .12s ease-out}
.lghc-mi{display:flex;align-items:center;gap:9px;width:100%;padding:6px 10px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;text-decoration:none;cursor:pointer}
.lghc-mi:hover,.lghc-mi:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
.lghc-mi-danger{color:var(--dsw-alias-state-error-primary)}
.lghc-mi-danger:hover{background:var(--dsw-alias-interactive-bg-hover-danger)}
.lghc-sep{height:1px;margin:4px 2px;background:var(--dsw-alias-border-l1)}
.lghc-confirm{margin:2px 8px 8px 40px;padding:10px 12px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover-danger)}
.lghc-confirm .lghc-row{justify-content:flex-end;margin-top:8px}
.lghc-addrow{margin-right:auto}
.lghc-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:28px 12px;text-align:center;color:var(--dsw-alias-label-tertiary)}
.lghc-empty-icon{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.lghc-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;padding:3px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover)}
.lghc-seg-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:4px 8px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-weight:500;cursor:pointer}
.lghc-seg-btn[aria-checked=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:var(--dsw-elevation-low,0 0 0 1px var(--dsw-alias-border-l2))}
.lghc-seg-btn:disabled{cursor:not-allowed;opacity:.55}
.lghc-tag{display:inline-flex;align-items:center;height:17px;padding:0 6px;border-radius:999px;background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-label-on-color);font-size:calc(10px + var(--dsh-content-font-delta-secondary,0px));font-weight:600}
.lghc-field{display:grid;gap:5px;margin-bottom:14px}
.lghc-label{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-weight:600}
.lghc-input-wrap{position:relative;display:flex;align-items:center}
.lghc-input{width:100%;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.lghc-input::placeholder{color:var(--dsw-alias-label-tertiary)}
.lghc-input:focus{border-color:var(--dsw-alias-brand-primary)}
.lghc-input:focus:not(:focus-visible){outline:none}
.lghc-input:disabled{opacity:.6}
.lghc-input-trailing{padding-right:36px}
.lghc-input-btn{position:absolute;right:3px;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.lghc-input-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.lghc-hint{color:var(--dsw-alias-label-tertiary);font-size:calc(12px + var(--dsh-content-font-delta-secondary,0px))}
.lghc-hint-warn{color:var(--dsw-alias-state-warn-label)}
.lghc-hint-error{color:var(--dsw-alias-state-error-primary)}
.lghc-code{display:block;margin:6px 0 10px;padding:14px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;overflow-wrap:anywhere;user-select:all}
.lghc-codebox{display:grid;justify-items:center;gap:10px;margin-top:4px;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-1);text-align:center}
.lghc-code-big{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:700;letter-spacing:.18em;user-select:all;color:var(--dsw-alias-label-primary)}
.lghc-steps{display:grid;gap:6px;margin:14px 0 0;padding:0;list-style:none}
.lghc-steps li{display:flex;align-items:center;gap:10px}
.lghc-steps b{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;border-radius:50%;background:var(--dsw-alias-interactive-bg-hover);font-size:11px}
.lghc-status{display:flex;align-items:center;gap:8px;margin-top:14px;padding:9px 12px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.lghc-status-end{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}
.lghc-spin{display:inline-flex;animation:lghc-spin 1s linear infinite;color:var(--dsw-alias-brand-primary)}
.lghc-success{display:flex;flex-direction:column;align-items:center;gap:10px;padding:20px 12px 8px;text-align:center}
.lghc-success-icon{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-label-on-color);animation:lghc-pop .22s ease-out}
.lghc-success-title{font-size:var(--dsw-font-m-18-font-size,16px);font-weight:600}
.lghc-alert{display:flex;align-items:center;gap:8px;margin-top:12px;padding:8px 12px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}
.lghc-tip{display:flex;align-items:flex-start;gap:8px;margin:0 0 12px;color:var(--dsw-alias-label-tertiary)}
.lghc-chip{display:inline-flex;align-items:center;gap:5px;box-sizing:border-box;height:22px;max-width:11rem;padding:0 7px 0 3px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;white-space:nowrap}
.lghc-chip:hover,.lghc-chip[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.lghc-chip:disabled{opacity:.55;cursor:default}
.lghc-chip-label{overflow:hidden;text-overflow:ellipsis}
/* Floating panels portal to the document body. The composer seat is a containing block for fixed
   descendants (will-change: transform), so a panel rendered inside it would be clipped. */
.lghc-float,.lghc-float *{box-sizing:border-box}
.lghc-float{color-scheme:light;font-family:inherit;line-height:1.45}
body[data-ds-dark-theme] .lghc-float{color-scheme:dark}
.lghc-pop,.lghc-toast{position:fixed;z-index:50;white-space:normal;font-size:calc(13px + var(--dsh-content-font-delta,0px));line-height:1.45;animation:lghc-in .12s ease-out}
.lghc-pop{width:17.5rem;padding:5px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent)}
.lghc-pop-head{padding:6px 9px 4px;color:var(--dsw-alias-label-tertiary);font-size:calc(12px + var(--dsh-content-font-delta-secondary,0px));font-weight:600}
.lghc-opt{display:flex;align-items:center;gap:10px;width:100%;padding:6px 9px;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.lghc-opt:hover,.lghc-opt:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
.lghc-opt[aria-selected=true]{background:var(--dsw-alias-interactive-bg-hover)}
.lghc-opt-text{flex:1;min-width:0;display:grid;line-height:1.3}
.lghc-check{flex:none;color:var(--dsw-alias-label-primary)}
.lghc-toast{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 12px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-on-color);box-shadow:var(--dsw-elevation-prominent)}
.lghc-toast-btn{padding:2px 8px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:inherit;font:inherit;font-weight:600;text-decoration:underline;cursor:pointer}
.lghc-chip-compact{position:relative;justify-content:center;width:22px;margin:0 4px;padding:0;border-color:transparent;overflow:visible}
.lghc-chip-compact::after{content:"";position:absolute;inset:-11px}
.lghc-chip-compact .lghc-spin{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.lghc-chip-dot{position:absolute;right:-2px;bottom:-2px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary);box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-2)}
.lghc-scrim{position:fixed;inset:0;z-index:49;animation:lghc-fade .18s ease-out}
.lghc-pop.lghc-sheet{position:fixed;left:0;right:0;bottom:0;z-index:50;width:auto;max-height:80dvh;overflow:auto;padding:6px 0 calc(10px + env(safe-area-inset-bottom,0px));border:0;border-top:1px solid var(--dsw-alias-border-l2);border-radius:18px 18px 0 0;font-size:calc(15px + var(--dsh-content-font-delta,0px));animation:lghc-up .22s ease-out;touch-action:pan-y}
.lghc-grab{width:36px;height:5px;margin:4px auto 8px;border-radius:3px;background:var(--dsw-alias-border-l3)}
.lghc-sheet-head{display:flex;align-items:center;gap:10px;padding:2px 16px 10px}
.lghc-sheet-head .lghc-title{font-size:17px}
.lghc-sheet .lghc-opt{min-height:60px;gap:14px;padding:8px 16px;border-radius:0}
.lghc-sheet .lghc-mi{min-height:50px;gap:14px;padding:0 16px;border-radius:0;font-size:inherit}
.lghc-sheet .lghc-sep{margin:6px 16px}
.lghc-sheet .lghc-alert{margin:6px 16px}
.lghc-toast.lghc-toast-full{padding:10px 8px 10px 14px;border-radius:var(--dsw-radius-lg);font-size:calc(14px + var(--dsh-content-font-delta,0px))}
.lghc-toast-full .lghc-toast-btn{margin-left:auto;min-height:36px;padding:0 12px}
.lghc-action-root{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;justify-content:flex-end;padding:0 10px calc(10px + env(safe-area-inset-bottom,0px))}
.lghc-action-root>.lghc-scrim{z-index:0}
.lghc-action{position:relative;z-index:1;display:grid;gap:8px;animation:lghc-up .22s ease-out}
.lghc-action-grp{overflow:hidden;border-radius:14px;background:var(--dsw-alias-bg-layer-2)}
.lghc-action-head{padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-tertiary);font-size:13px;text-align:center;overflow-wrap:anywhere}
.lghc-action-head b{color:var(--dsw-alias-label-primary)}
.lghc-action .lghc-mi{justify-content:center;min-height:54px;border-radius:0;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-link);font-size:17px}
.lghc-action .lghc-mi:last-child{border-bottom:0}
.lghc-action .lghc-mi-danger{color:var(--dsw-alias-state-error-primary)}
.lghc-action-cancel{min-height:54px;border:0;border-radius:14px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-link);font:inherit;font-size:17px;font-weight:600;cursor:pointer}
@media (max-width:640px){
.lghc-dlg{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border:0;border-radius:0;font-size:calc(15px + var(--dsh-content-font-delta,0px))}
.lghc-head{padding:calc(8px + env(safe-area-inset-top,0px)) 10px 10px 14px}
.lghc-head .lghc-btn-icon{width:40px;height:40px}
.lghc-body-list{padding:6px}
.lghc-pick{min-height:64px;padding:12px}
.lghc-kebab{width:40px;height:40px}
.lghc-btn{height:40px}
.lghc-btn-sm{height:36px}
.lghc-input{height:44px;font-size:16px}
.lghc-seg-btn{min-height:40px}
.lghc-foot{flex-direction:column;align-items:stretch;gap:8px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px))}
.lghc-foot .lghc-hint{text-align:center}
.lghc-addrow{margin:0;height:46px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-on-color)}
.lghc-addrow:hover{background:var(--dsw-alias-button-primary-hover)}
.lghc-confirm{margin:2px 6px 8px}
}
@keyframes lghc-up{from{transform:translateY(100%)}to{transform:none}}
@keyframes lghc-fade{from{opacity:0}to{opacity:1}}
@keyframes lghc-spin{to{transform:rotate(360deg)}}
@keyframes lghc-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes lghc-pop{from{transform:scale(.6);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.lghc-body,.lghc-spin,.lghc-success-icon,.lghc-menu,.lghc-pop,.lghc-toast,.lghc-scrim,.lghc-action,.lghc-item,.lghc-radio,.lghc-btn{animation:none;transition:none}}
`;

    // ---- icons ----
    const svg = (size, ...shapes) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { flex: 'none' } }, ...shapes);
    const p = (d, extra) => h('path', { d, ...extra });
    const c = (cx, cy, r) => h('circle', { cx, cy, r });
    const icons = {
      back: () => svg(16, p('M15 18l-6-6 6-6')),
      close: () => svg(16, p('M6 6l12 12'), p('M18 6L6 18')),
      check: (size = 16) => svg(size, p('M5 12l5 5L20 7')),
      caret: () => svg(12, p('M7 10l5 5 5-5')),
      plus: (size = 16) => svg(size, p('M12 5v14'), p('M5 12h14')),
      dots: () => h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true }, c(5, 12, 1.8), c(12, 12, 1.8), c(19, 12, 1.8)),
      slash: () => svg(12, p('M7 7l10 10')),
      gear: () => svg(15, c(12, 12, 3), p('M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1')),
      copy: () => svg(14, p('M9 9h10v12H9z'), p('M5 15H4V3h12v1')),
      eye: () => svg(16, p('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z'), c(12, 12, 3)),
      eyeOff: () => svg(16, p('M3 3l18 18'), p('M10 5.3A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.7'), p('M6.6 6.6C3.7 8.6 2 12 2 12s4 7 10 7c1.5 0 2.8-.4 4-1')),
      trash: () => svg(14, p('M4 7h16'), p('M10 11v6'), p('M14 11v6'), p('M6 7l1 13h10l1-13'), p('M9 7V4h6v3')),
      external: () => svg(12, p('M14 4h6v6'), p('M20 4l-9 9'), p('M19 14v6H5V6h6')),
      user: () => svg(22, c(12, 8, 4), p('M4 21c0-4 4-6 8-6s8 2 8 6')),
      alert: (size = 16) => svg(size, p('M12 3l10 18H2L12 3Z'), p('M12 10v4'), c(12, 17.5, .6)),
      info: () => svg(14, c(12, 12, 9), p('M12 11v5'), c(12, 8, .6)),
      spinner: () => svg(14, p('M12 3a9 9 0 1 0 9 9', { strokeDasharray: '42 30' })),
    };
    const METHODS = { device: 'mDevice', pat: 'mPat', ssh: 'mSsh' };
    const TYPES = { pat: 'typePat', ssh: 'typeSsh', gh: 'typeDevice' };

    const isState = data => !!data && Array.isArray(data.profiles) && data.profiles.every(p => p && typeof p.name === 'string' && idPattern.test(p.name) && ['pat', 'ssh', 'gh'].includes(p.type) && (p.login === undefined || p.login === null || typeof p.login === 'string')) &&
      (data.selected === null || (typeof data.selected === 'string' && idPattern.test(data.selected))) && typeof data.runner === 'string' && data.runner.startsWith('/');
    const isDevice = data => !!data && typeof data.userCode === 'string' && data.userCode.length <= 32 && data.verificationUri === 'https://github.com/login/device' && Number.isFinite(data.interval) &&
      (data.expiresIn === undefined || data.expiresIn === null || Number.isFinite(data.expiresIn));
    const loginPattern = /^[A-Za-z\d-]{1,39}$/;
    async function call(url, init) {
      let response, data = null;
      try { response = await fetch(url, init); } catch { throw fail('network'); }
      if (response.status === 401 || response.status === 403) throw fail('deniedHost');
      try { data = await response.json(); } catch { /* An empty or non-JSON body fails below. */ }
      try { await response.body?.cancel(); } catch { /* The body is already consumed. */ }
      if (!response.ok) throw fail(data && Object.hasOwn(en, data.error) ? data.error : 'requestFailed');
      if (!data || typeof data !== 'object') throw fail('badResponse');
      return data;
    }
    const readState = session => call(`${route}?sessionId=${encodeURIComponent(session)}`, { headers: { accept: 'application/json' } }).then(data => { if (!isState(data)) throw fail('badResponse'); return data; });
    const messageOf = (t, e) => e && Object.hasOwn(en, e.key) ? t(e.key) : t('requestFailed');
    async function copyText(text, ref) {
      try { if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* Fall through to selection. */ }
      // Without a clipboard API, select the text so the user can press Ctrl+C.
      try {
        const el = ref?.current;
        if (!el || typeof document === 'undefined' || typeof document.createRange !== 'function') return false;
        const range = document.createRange(); range.selectNodeContents(el);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        return true;
      } catch { return false; }
    }
    // Close a floating panel when a pointer goes down outside it.
    function useOutside(open, refs, onOutside) {
      React.useEffect(() => {
        if (!open || typeof document === 'undefined') return;
        const handler = e => { if (!refs.some(r => r.current && typeof r.current.contains === 'function' && r.current.contains(e.target))) onOutside(); };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
      }, [open]);
    }
    // Arrow keys move focus between the items of a group. Only rendered DOM nodes can take focus.
    function arrowFocus(e, container, selector) {
      if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
      const root = container.current;
      if (!root || typeof root.querySelectorAll !== 'function') return;
      const items = Array.from(root.querySelectorAll(selector)).filter(n => !n.disabled);
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(typeof document !== 'undefined' ? document.activeElement : null);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1) + items.length) % items.length;
      items[next].focus();
      return items[next];
    }
    const remaining = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    // Portaled panels leave the .lghc scope, so they carry their own theme class and key handling.
    const float = (props, ...children) => createPortal(h('div', { ...props, className: 'lghc lghc-float' + (props.className ? ' ' + props.className : '') }, ...children), document.body);
    // Phones get a bottom sheet, an action sheet and a full-screen dialog in place of floating panels,
    // because a panel anchored to the chip runs off a narrow screen.
    const narrowQuery = '(max-width: 640px)';
    const isNarrow = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !!window.matchMedia(narrowQuery).matches;
    function useNarrow() {
      const [narrow, setNarrow] = React.useState(isNarrow());
      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const query = window.matchMedia(narrowQuery);
        const update = () => setNarrow(!!query.matches);
        query.addEventListener?.('change', update);
        return () => query.removeEventListener?.('change', update);
      }, []);
      return narrow;
    }

    function Avatar({ name, login, size }) {
      const [broken, setBroken] = React.useState(false);
      const cls = 'lghc-avatar' + (size ? ' lghc-avatar-' + size : '');
      return h('span', { className: cls, 'aria-hidden': true },
        (name || '?').slice(0, 1),
        login && loginPattern.test(login) && !broken ? h('img', { src: `https://github.com/${login}.png?size=64`, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onError: () => setBroken(true) }) : null);
    }
    const NoneAvatar = ({ size }) => h('span', { className: 'lghc-avatar lghc-avatar-none' + (size ? ' lghc-avatar-' + size : ''), 'aria-hidden': true }, icons.slash());
    const Meta = ({ t, profile }) => h('span', { className: 'lghc-meta' },
      profile.login ? [h('span', { key: 'l' }, '@' + profile.login), h('i', { key: 'd', className: 'lghc-dot' })] : null,
      h('span', null, t(TYPES[profile.type])));

    // ---- the composer dock: one chip that opens a quick switcher ----
    const rootStyle = { fontFamily: 'inherit', fontSize: 'var(--dsh-content-font-size-secondary, 13px)', lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))', display: 'inline-flex', alignItems: 'center', gap: 2, flex: '0 1 auto', minWidth: 0, maxWidth: 'min(16rem, 60vw)', color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'nowrap' };
    const chipStyle = { height: 22 };

    function Panel({ t, session }) {
      const [data, setData] = React.useState(null);
      const [error, setError] = React.useState('');
      const [pending, setPending] = React.useState('');
      const [pop, setPop] = React.useState(null);
      const [toast, setToast] = React.useState(null);
      const dialog = React.useRef(null);
      const chip = React.useRef(null);
      const popRef = React.useRef(null);
      const narrow = useNarrow();
      const drag = React.useRef(null);
      const serial = React.useRef(0);
      const inFlight = React.useRef(false);
      const listedAt = React.useRef(0);
      const run = React.useCallback(async () => {
        if (inFlight.current) return;
        inFlight.current = true;
        const seq = ++serial.current;
        setPending('list');
        try {
          const next = await readState(session);
          if (seq === serial.current) { setData(next); setError(''); listedAt.current = Date.now(); }
        } catch (e) {
          if (seq === serial.current) { setData(null); setError(e?.key === 'unavailable' ? t('unavailableHost') : messageOf(t, e)); }
        } finally {
          if (seq === serial.current) { inFlight.current = false; setPending(''); }
        }
      }, [session, t]);
      const change = React.useCallback(async (body, check) => {
        setError('');
        const next = await call(route, post({ sessionId: session, ...body }));
        if (!(check ? check(next) : isState(next))) throw fail('badResponse');
        setData(current => ({ ...current, ...next }));
        return next;
      }, [session]);
      // Actions inside the dialog report failures here, under the heading.
      const report = React.useCallback(e => setError(messageOf(t, e)), [t]);
      React.useEffect(() => {
        run();
        return () => { serial.current++; inFlight.current = false; };
      }, [run]);
      // Profiles are created in the dialog. Refresh when the user comes back, at most once per second.
      React.useEffect(() => {
        const refresh = () => { if (Date.now() - listedAt.current > 1000) run(); };
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
      }, [run]);
      React.useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(current => (current === toast ? null : current)), 6000);
        return () => clearTimeout(timer);
      }, [toast]);
      const profiles = data?.profiles ?? [];
      const selected = data?.selected ?? null;
      const current = profiles.find(p => p.name === selected);
      const [view, setView] = React.useState('list');
      const go = next => setView(next);
      // While the server confirms a switch, this is the target: a profile name, or null for "No profile".
      const [switching, setSwitching] = React.useState(undefined);
      const [popError, setPopError] = React.useState('');
      // A view change replaces the body, so move focus to the heading instead of dropping it.
      const heading = React.useRef(null);
      React.useEffect(() => { heading.current?.focus?.(); }, [view]);
      // The popover and toast are fixed to the viewport above the chip, so no composer container clips them.
      const anchor = () => {
        const rect = chip.current?.getBoundingClientRect?.();
        const height = typeof window !== 'undefined' ? window.innerHeight : undefined;
        return rect && Number.isFinite(height) ? { left: Math.max(8, rect.left), bottom: height - rect.top + 6 } : { left: 8, bottom: 56 };
      };
      // On a phone the toast spans the screen above the composer, so it never covers the send button.
      // The composer seat is the nearest ancestor of the chip tall enough to hold the message box.
      const toastAt = () => {
        if (!narrow) return anchor();
        const height = typeof window !== 'undefined' ? window.innerHeight : undefined;
        for (let node = chip.current?.parentElement; node && node !== document.body; node = node.parentElement) {
          const rect = node.getBoundingClientRect?.();
          if (rect && Number.isFinite(height) && rect.height >= 90 && rect.height < height * 0.6) return { full: true, bottom: height - rect.top + 8 };
        }
        return { ...anchor(), full: true };
      };
      const closePop = (refocus = true) => { setPop(null); if (refocus) chip.current?.focus?.(); };
      useOutside(!!pop, [popRef, chip], () => closePop(false));
      React.useEffect(() => {
        if (!pop) return;
        const root = popRef.current;
        (root?.querySelector?.('[aria-selected=true]') ?? root?.querySelector?.('[role=option]'))?.focus?.();
      }, [pop]);
      const openDialog = () => { closePop(false); setToast(null); dialog.current.showModal(); };
      // The click applies at once. The list locks with a spinner on the chosen row until the server confirms.
      const switchTo = async name => {
        const previous = selected;
        const from = selected;
        if (switching !== undefined || name === from && !popError) { closePop(); return; }
        setPopError(''); setToast(null);
        setSwitching(name);
        setData(current => current && { ...current, selected: name });
        try {
          const next = await change({ select: name });
          closePop(false);
          const profile = next.profiles.find(p => p.name === name);
          setToast({ name, login: profile?.login, previous: from, at: toastAt() });
        } catch (e) {
          // Put the selection back, and keep the switcher open so the user can retry or choose another.
          setData(current => current && { ...current, selected: from });
          setPopError(messageOf(t, e));
          report(e);
        } finally { setSwitching(undefined); }
      };
      const undo = async () => {
        const target = toast?.previous ?? null;
        setToast(null);
        if (switching !== undefined) return;
        const from = selected;
        setSwitching(target);
        setData(current => current && { ...current, selected: target });
        try { await change({ select: target }); }
        catch (e) {
          // An undo that fails cannot be undone again, so show what the server really holds.
          try { const real = await readState(session); setData(real); } catch { setData(current => current && { ...current, selected: from }); }
          report(e);
        } finally { setSwitching(undefined); }
      };
      const noProfiles = data && !profiles.length && !selected;
      const confirming = switching !== undefined;
      const label = !data ? (error ? t('unavailable') : t('loading')) : current ? current.name : selected ? selected + ' · ' + t('unavailable') : t('none');
      const hint = confirming ? t('switching') : error || (selected ? t('scoped') + '. ' + t('restriction') : t('switchProfile'));
      const title = { list: ['title', 'subtitle'], add: ['addTitle', 'addSubtitle'] };
      const options = [...profiles.map(p => ({ key: p.name, value: p.name, profile: p })), { key: '', value: null }];

      return h('span', { className: 'lghc', style: rootStyle },
        h('style', null, css),
        noProfiles
          ? h('button', { type: 'button', ref: chip, className: 'lghc-chip', style: chipStyle, title: t('setUp'), onClick: openDialog }, icons.plus(13), t('setUp'))
          : h('button', { type: 'button', ref: chip, className: 'lghc-chip' + (narrow ? ' lghc-chip-compact' : ''), style: chipStyle, title: hint, 'aria-label': t('switchProfile') + ': ' + label, 'aria-busy': confirming ? 'true' : 'false', 'aria-haspopup': 'listbox', 'aria-expanded': pop ? 'true' : 'false', disabled: !data && !error || confirming || pending === 'list' && !data,
              onClick: () => { if (pop) closePop(); else { setToast(null); setPopError(''); if (!data) run(); setPop(anchor()); } },
              onKeyDown: e => { if (e.key === 'ArrowDown' && !pop) { e.preventDefault(); setToast(null); setPopError(''); if (!data) run(); setPop(anchor()); } } },
              ...(narrow
                ? [current ? h(Avatar, { key: 'a', name: current.name, login: current.login, size: 'sm' }) : h(NoneAvatar, { key: 'a', size: 'sm' }),
                   confirming ? h('span', { key: 's', className: 'lghc-spin' }, icons.spinner()) : selected ? h('span', { key: 'd', className: 'lghc-chip-dot' }) : null]
                : [current ? h(Avatar, { key: 'a', name: current.name, login: current.login, size: 'xs' }) : h(NoneAvatar, { key: 'a', size: 'xs' }),
                   h('span', { key: 'l', className: 'lghc-chip-label' }, label), confirming ? h('span', { key: 's', className: 'lghc-spin' }, icons.spinner()) : h('span', { key: 'c', style: { display: 'inline-flex' } }, icons.caret())])),
        pop ? (narrow
          ? float({ className: 'lghc-sheet-root' },
              h('div', { className: 'lghc-scrim', 'aria-hidden': true, onClick: () => closePop() }),
              h('div', { ref: popRef, className: 'lghc-pop lghc-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('popTitle'),
                  onKeyDown: e => { if (e.key === 'Escape') { e.preventDefault(); closePop(); } else arrowFocus(e, popRef, '[role=option],.lghc-mi'); },
                  // Swipe down from the top of the sheet to close it.
                  onTouchStart: e => { drag.current = popRef.current?.scrollTop > 0 ? null : e.touches?.[0]?.clientY ?? null; },
                  onTouchMove: e => { if (drag.current === null) return; const dy = Math.max(0, (e.touches?.[0]?.clientY ?? drag.current) - drag.current); if (popRef.current) popRef.current.style.transform = dy ? `translateY(${dy}px)` : ''; },
                  onTouchEnd: e => { if (drag.current === null) return; const dy = (e.changedTouches?.[0]?.clientY ?? drag.current) - drag.current; drag.current = null; if (popRef.current) popRef.current.style.transform = ''; if (dy > 80) closePop(); } },
                h('div', { className: 'lghc-grab', 'aria-hidden': true }),
                h('div', { className: 'lghc-sheet-head' },
                  h('div', { className: 'lghc-head-text' }, h('div', { className: 'lghc-title' }, t('profile')), h('p', { className: 'lghc-sub' }, t('sheetSub'))),
                  h('button', { className: 'lghc-btn lghc-btn-ghost lghc-btn-icon', type: 'button', 'aria-label': t('close'), title: t('close'), onClick: () => closePop() }, icons.close())),
            data
              ? h('div', { role: 'listbox', 'aria-label': t('profile'), 'aria-busy': confirming ? 'true' : 'false' }, options.map(o => {
                  const isTarget = confirming && o.value === switching;
                  const isChecked = o.value === selected;
                  return h('button', { key: o.key, type: 'button', role: 'option', className: 'lghc-opt', 'aria-selected': isChecked ? 'true' : 'false', 'aria-disabled': confirming ? 'true' : 'false', disabled: confirming, onClick: () => switchTo(o.value) },
                    o.profile ? h(Avatar, { name: o.profile.name, login: o.profile.login, size: narrow ? undefined : 'sm' }) : h(NoneAvatar, { size: narrow ? undefined : 'sm' }),
                    h('span', { className: 'lghc-opt-text' },
                      h('span', { className: 'lghc-name' }, o.profile ? o.profile.name : t('none')),
                      h('span', { className: 'lghc-hint' }, isTarget ? t('switching') : o.profile ? (o.profile.login ? '@' + o.profile.login : t(TYPES[o.profile.type])) : t('noneHint'))),
                    isTarget ? h('span', { className: 'lghc-spin', role: 'status' }, icons.spinner()) : isChecked ? h('span', { className: 'lghc-check' }, icons.check(15)) : null);
                }))
              : h('div', { className: 'lghc-tip', role: 'alert', style: { padding: '4px 9px' } }, error || t('loading')),
            popError ? h('div', { className: 'lghc-alert', role: 'alert', style: { margin: '4px 5px 2px' } }, icons.alert(14), popError) : null,
            h('div', { className: 'lghc-sep' }),
            data ? null : h('button', { type: 'button', className: 'lghc-mi', onClick: run }, t('retry')),
            h('button', { type: 'button', className: 'lghc-mi', disabled: confirming, 'aria-label': t('manage'), onClick: openDialog }, icons.gear(), t('manageShort'))))
          : float({ ref: popRef, className: 'lghc-pop', role: 'dialog', 'aria-label': t('popTitle'), style: { left: pop.left, bottom: pop.bottom },
            onKeyDown: e => { if (e.key === 'Escape') { e.preventDefault(); closePop(); } else arrowFocus(e, popRef, '[role=option],.lghc-mi'); } },
            h('div', { className: 'lghc-pop-head' }, t('popTitle')),
            data
              ? h('div', { role: 'listbox', 'aria-label': t('profile'), 'aria-busy': confirming ? 'true' : 'false' }, options.map(o => {
                  const isTarget = confirming && o.value === switching;
                  const isChecked = o.value === selected;
                  return h('button', { key: o.key, type: 'button', role: 'option', className: 'lghc-opt', 'aria-selected': isChecked ? 'true' : 'false', 'aria-disabled': confirming ? 'true' : 'false', disabled: confirming, onClick: () => switchTo(o.value) },
                    o.profile ? h(Avatar, { name: o.profile.name, login: o.profile.login, size: 'sm' }) : h(NoneAvatar, { size: 'sm' }),
                    h('span', { className: 'lghc-opt-text' },
                      h('span', { className: 'lghc-name' }, o.profile ? o.profile.name : t('none')),
                      h('span', { className: 'lghc-hint' }, isTarget ? t('switching') : o.profile ? (o.profile.login ? '@' + o.profile.login : t(TYPES[o.profile.type])) : t('noneHint'))),
                    isTarget ? h('span', { className: 'lghc-spin', role: 'status' }, icons.spinner()) : isChecked ? h('span', { className: 'lghc-check' }, icons.check(15)) : null);
                }))
              : h('div', { className: 'lghc-tip', role: 'alert', style: { padding: '4px 9px' } }, error || t('loading')),
            popError ? h('div', { className: 'lghc-alert', role: 'alert', style: { margin: '4px 5px 2px' } }, icons.alert(14), popError) : null,
            h('div', { className: 'lghc-sep' }),
            data ? null : h('button', { type: 'button', className: 'lghc-mi', onClick: run }, t('retry')),
            h('button', { type: 'button', className: 'lghc-mi', disabled: confirming, 'aria-label': t('manage'), onClick: openDialog }, icons.gear(), t('manageShort')))) : null,
        toast ? float({ className: 'lghc-toast' + (toast.at.full ? ' lghc-toast-full' : ''), role: 'status', style: toast.at.full ? { left: 12, right: 12, bottom: toast.at.bottom } : { left: toast.at.left, bottom: toast.at.bottom } },
            icons.check(15),
            h('span', null, ...(toast.name ? [t('nowUsing'), ' ', h('b', null, toast.name), toast.login ? ' (@' + toast.login + ')' : ''] : [t('cleared')])),
            h('button', { type: 'button', className: 'lghc-toast-btn', onClick: undo, disabled: confirming }, t('undo'))) : null,
        h('dialog', { ref: dialog, className: 'lghc-dlg', 'aria-labelledby': 'lghc-title', onClose: () => { go('list'); run(); } },
          h('div', { className: 'lghc-head' },
            view === 'list' ? null : h('button', { className: 'lghc-btn lghc-btn-ghost lghc-btn-icon', type: 'button', 'aria-label': t('back'), title: t('back'), onClick: () => go('list') }, icons.back()),
            h('div', { className: 'lghc-head-text' },
              h('h3', { id: 'lghc-title', ref: heading, tabIndex: -1, className: 'lghc-title' }, t(title[view][0])),
              h('p', { className: 'lghc-sub' }, t(title[view][1]))),
            h('button', { className: 'lghc-btn lghc-btn-ghost lghc-btn-icon', type: 'button', 'aria-label': t('close'), title: t('close'), onClick: () => dialog.current.close() }, icons.close())),
          data
            ? h(Manager, { t, session, data, change, view, go, report, error })
            : h('div', { className: 'lghc-body' }, error ? h('div', { className: 'lghc-empty' }, h('p', null, error), h('button', { className: 'lghc-btn', type: 'button', onClick: run }, t('retry'))) : h('p', { className: 'lghc-hint', role: 'status' }, t('loading')))));
    }

    function ProfileRow({ t, profile, name, checked, busy, switching, menuOpen, setMenu, confirming, setConfirm, onSelect, onRemove, onCopy, copied }) {
      const menuRef = React.useRef(null);
      const kebab = React.useRef(null);
      const narrow = useNarrow();
      useOutside(menuOpen, [menuRef, kebab], () => setMenu(''));
      React.useEffect(() => { if (menuOpen) menuRef.current?.querySelector?.('.lghc-mi')?.focus?.(); }, [menuOpen]);
      // The menu is fixed to the viewport under its button, so the scrolling list cannot clip it.
      const [at, setAt] = React.useState(null);
      const toggle = () => {
        if (menuOpen) { setMenu(''); return; }
        const rect = kebab.current?.getBoundingClientRect?.();
        const width = typeof window !== 'undefined' ? window.innerWidth : undefined, height = typeof window !== 'undefined' ? window.innerHeight : undefined;
        // Open upward when the space below is short.
        setAt(rect && Number.isFinite(width) ? { right: Math.max(8, width - rect.right), ...(height - rect.bottom < 140 ? { bottom: height - rect.top + 4 } : { top: rect.bottom + 4 }) } : null);
        setMenu(name);
      };
      const closeMenu = () => { setMenu(''); kebab.current?.focus?.(); };
      return h('div', null,
        h('div', { className: 'lghc-item' + (checked ? ' lghc-item-selected' : ''), 'data-profile': name },
          h('button', { type: 'button', role: 'radio', className: 'lghc-pick', 'aria-checked': checked ? 'true' : 'false', tabIndex: checked ? 0 : -1, disabled: !!busy && !checked, onClick: () => onSelect(name) },
            switching ? h('span', { className: 'lghc-spin', role: 'status', style: { flex: 'none', width: 16, height: 16, alignItems: 'center', justifyContent: 'center' } }, icons.spinner()) : h('span', { className: 'lghc-radio' }),
            profile ? h(Avatar, { name: profile.name, login: profile.login }) : h(NoneAvatar, null),
            h('span', { className: 'lghc-pick-text' },
              h('span', { className: 'lghc-name' }, profile ? profile.name : name),
              profile ? h(Meta, { t, profile }) : h('span', { className: 'lghc-meta' }, h('span', { className: 'lghc-warn' }, icons.alert(12), t('missing'))))),
          profile ? h('button', { ref: kebab, type: 'button', className: 'lghc-btn lghc-btn-ghost lghc-btn-icon lghc-kebab', 'aria-label': t('more') + ' ' + name, title: t('more') + ' ' + name, 'aria-haspopup': 'menu', 'aria-expanded': menuOpen ? 'true' : 'false', disabled: !!busy, onClick: toggle }, icons.dots()) : null,
          menuOpen && narrow ? h('div', { className: 'lghc-action-root' },
            h('div', { className: 'lghc-scrim', 'aria-hidden': true, onClick: closeMenu }),
            h('div', { className: 'lghc-action', ref: menuRef, role: 'menu', 'aria-label': t('more') + ' ' + name, onKeyDown: e => { if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); closeMenu(); } else arrowFocus(e, menuRef, '.lghc-mi'); } },
              h('div', { className: 'lghc-action-grp' },
                h('div', { className: 'lghc-action-head' }, h('b', null, name), profile.login ? ' · @' + profile.login : ''),
            profile.type === 'ssh' && profile.publicKey ? h('button', { type: 'button', role: 'menuitem', className: 'lghc-mi', onClick: () => { onCopy(profile.publicKey, name); closeMenu(); } }, icons.copy(), copied === name ? t('copied') : t('copyKey')) : null,
            profile.login && loginPattern.test(profile.login) ? h('a', { role: 'menuitem', className: 'lghc-mi', href: `https://github.com/${profile.login}`, target: '_blank', rel: 'noopener noreferrer', onClick: () => setMenu('') }, icons.external(), t('viewGithub')) : null,
            h('button', { type: 'button', role: 'menuitem', className: 'lghc-mi lghc-mi-danger', onClick: () => { setMenu(''); setConfirm(name); } }, icons.trash(), t('remove'))),
              h('button', { type: 'button', className: 'lghc-action-cancel', onClick: closeMenu }, t('cancel')))) : null,
          menuOpen && !narrow ? h('div', { ref: menuRef, className: 'lghc-menu', role: 'menu', style: at ?? { right: 8, top: 0, position: 'absolute' }, 'aria-label': t('more') + ' ' + name, onKeyDown: e => { if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); closeMenu(); } else arrowFocus(e, menuRef, '.lghc-mi'); } },
            profile.type === 'ssh' && profile.publicKey ? h('button', { type: 'button', role: 'menuitem', className: 'lghc-mi', onClick: () => { onCopy(profile.publicKey, name); closeMenu(); } }, icons.copy(), copied === name ? t('copied') : t('copyKey')) : null,
            profile.login && loginPattern.test(profile.login) ? h('a', { role: 'menuitem', className: 'lghc-mi', href: `https://github.com/${profile.login}`, target: '_blank', rel: 'noopener noreferrer', onClick: () => setMenu('') }, icons.external(), t('viewGithub')) : null,
            profile.publicKey || profile.login ? h('div', { className: 'lghc-sep', role: 'separator' }) : null,
            h('button', { type: 'button', role: 'menuitem', className: 'lghc-mi lghc-mi-danger', onClick: () => { setMenu(''); setConfirm(name); } }, icons.trash(), t('remove'))) : null),
        confirming ? h('div', { className: 'lghc-confirm', role: 'alertdialog', 'aria-label': t('confirmRemove') + ' ' + name },
          h('div', null, h('b', null, t('removeProfile') + ' “' + name + '”?'), ' ', t('removeHint')),
          h('div', { className: 'lghc-row' },
            h('button', { className: 'lghc-btn lghc-btn-sm', type: 'button', disabled: !!busy, onClick: () => setConfirm('') }, t('cancel')),
            h('button', { className: 'lghc-btn lghc-btn-danger lghc-btn-sm', type: 'button', disabled: !!busy, onClick: () => onRemove(name) }, t('confirmRemove')))) : null);
    }

    function ProfileList({ t, data, change, go, report }) {
      const [busy, setBusy] = React.useState('');
      const [menu, setMenu] = React.useState('');
      const [confirm, setConfirm] = React.useState('');
      const [copied, setCopied] = React.useState('');
      const group = React.useRef(null);
      const act = async (key, body) => {
        if (busy) return false;
        setBusy(key);
        try { await change(body); return true; } catch (e) { report(e); return false; } finally { setBusy(''); }
      };
      // The row shows as chosen at once. If the server refuses, the choice goes back.
      // `change` updates the shared state only after the server answers, so the local copy
      // carries the choice in the meantime.
      const [chosen, setChosen] = React.useState(undefined);
      const select = async name => {
        if (busy || name === data.selected) return;
        setBusy('select'); setChosen(name);
        try { await change({ select: name }); }
        catch (e) { report(e); }
        finally { setBusy(''); setChosen(undefined); }
      };
      const shown = chosen === undefined ? data.selected : chosen;
      const remove = async name => { if (await act('remove', { remove: name })) setConfirm(''); };
      const copy = async (text, name) => {
        if (!(await copyText(text))) return;
        setCopied(name);
        setTimeout(() => setCopied(current => (current === name ? '' : current)), 1600);
      };
      const missing = data.selected && !data.profiles.some(p => p.name === data.selected) ? data.selected : null;
      const names = [...data.profiles.map(p => p.name), ...(missing ? [missing] : [])];
      const footer = h('div', { className: 'lghc-foot' },
        h('button', { className: 'lghc-btn lghc-btn-ghost lghc-addrow', type: 'button', onClick: () => go('add') }, icons.plus(), t('add')),
        h('span', { className: 'lghc-hint' }, t('applied')));
      if (!names.length) return [
        h('div', { key: 'b', className: 'lghc-body' }, h('div', { className: 'lghc-empty' },
          h('span', { className: 'lghc-empty-icon' }, icons.user()),
          h('div', { className: 'lghc-name' }, t('emptyTitle')),
          h('div', { className: 'lghc-hint' }, t('emptyDesc')),
          h('button', { className: 'lghc-btn lghc-btn-primary', type: 'button', onClick: () => go('add') }, t('addFirst')))),
      ];
      return [
        h('div', { key: 'b', className: 'lghc-body lghc-body-list', onScroll: () => setMenu('') },
          h('div', { ref: group, className: 'lghc-list', role: 'radiogroup', 'aria-labelledby': 'lghc-title',
              // Arrow keys move the selection, as in any radio group. Each move applies immediately.
              onKeyDown: e => { if (e.target?.getAttribute?.('role') !== 'radio') return; const next = arrowFocus(e, group, '[role=radio]'); if (next) next.click(); } },
            names.map(name => h(ProfileRow, { key: name, t, name, profile: data.profiles.find(p => p.name === name), checked: name === shown, busy, switching: busy === 'select' && name === chosen,
              menuOpen: menu === name, setMenu, confirming: confirm === name, setConfirm, onSelect: select, onRemove: remove, onCopy: copy, copied })),
            h('div', { className: 'lghc-item' + (shown ? '' : ' lghc-item-selected') },
              h('button', { type: 'button', role: 'radio', className: 'lghc-pick', 'aria-checked': shown ? 'false' : 'true', tabIndex: shown ? -1 : 0, disabled: !!busy && !!shown, onClick: () => select(null) },
                busy === 'select' && chosen === null ? h('span', { className: 'lghc-spin', role: 'status', style: { flex: 'none', width: 16, height: 16, alignItems: 'center', justifyContent: 'center' } }, icons.spinner()) : h('span', { className: 'lghc-radio' }), h(NoneAvatar, null),
                h('span', { className: 'lghc-pick-text' }, h('span', { className: 'lghc-name', style: { fontWeight: 500 } }, t('none')), h('span', { className: 'lghc-meta' }, t('noneHint'))))))),
        h('div', { key: 'f' }, footer),
      ];
    }

    function Added({ title, sub, primary, onPrimary, secondary, onSecondary, busy }) {
      return h('div', { className: 'lghc-success', role: 'status' },
        h('span', { className: 'lghc-success-icon' }, icons.check()),
        h('div', { className: 'lghc-success-title' }, title),
        sub ? h('div', { className: 'lghc-hint' }, sub) : null,
        h('div', { className: 'lghc-row', style: { justifyContent: 'center', marginTop: 6 } },
          h('button', { className: 'lghc-btn lghc-btn-primary', type: 'button', disabled: !!busy, onClick: onPrimary }, primary),
          h('button', { className: 'lghc-btn', type: 'button', disabled: !!busy, onClick: onSecondary }, secondary)));
    }

    function AddPanel({ t, session, data, change, go }) {
      const [view, setView] = React.useState('device');
      const [name, setName] = React.useState('');
      const [token, setToken] = React.useState('');
      const [show, setShow] = React.useState(false);
      const [publicKey, setPublicKey] = React.useState('');
      const [copied, setCopied] = React.useState('');
      const [device, setDevice] = React.useState(null);
      const [added, setAdded] = React.useState(null);
      const [busy, setBusy] = React.useState('');
      const [error, setError] = React.useState('');
      const [now, setNow] = React.useState(Date.now());
      const codeRef = React.useRef(null);
      const segRef = React.useRef(null);
      const id = name.trim();
      const taken = data.profiles.some(p => p.name === id);
      const nameOk = idPattern.test(id);
      const canSubmit = nameOk && !taken && !busy;
      const pending = device?.status === 'pending';
      const locked = !!busy || !!device || !!publicKey;
      async function startDevice(profileName) {
        setBusy('device'); setError('');
        try {
          const next = await call(route, post({ sessionId: session, create: 'device', name: profileName }));
          if (!isDevice(next)) throw fail('badResponse');
          setNow(Date.now());
          setDevice({ name: profileName, status: 'pending', ...next, expiresAt: next.expiresIn > 0 ? Date.now() + next.expiresIn * 1000 : null });
        } catch (e) { setError(messageOf(t, e)); }
        finally { setBusy(''); }
      }
      async function submit() {
        if (!canSubmit || device || publicKey) return;
        setBusy(view); setError('');
        try {
          if (view === 'pat') { const next = await change({ create: 'pat', name: id, token: token.trim() }); setToken(''); setAdded(next.profiles.find(p => p.name === id)?.login || true); }
          else if (view === 'ssh') { const next = await change({ create: 'ssh', name: id }, next => isState(next) && typeof next.publicKey === 'string'); setPublicKey(next.publicKey); }
          else await startDevice(id);
        } catch (e) { setError(messageOf(t, e)); }
        finally { setBusy(''); }
      }
      const copy = async (text, which) => {
        if (!(await copyText(text, codeRef))) return;
        setCopied(which);
        setTimeout(() => setCopied(current => (current === which ? '' : current)), 1600);
      };
      const useNow = async () => {
        if (busy) return;
        setBusy('use');
        try { await change({ select: id }); go('list'); }
        catch (e) { setError(messageOf(t, e)); }
        finally { setBusy(''); }
      };
      // Leaving this view, closing the dialog, or pressing Cancel ends a sign-in that still waits.
      const cancel = async profileName => {
        try { await call(route, post({ sessionId: session, cancel: profileName })); } catch { /* The host forgets a sign-in when its code expires. */ }
      };
      const latest = React.useRef(null);
      latest.current = device;
      React.useEffect(() => () => { if (latest.current?.status === 'pending') cancel(latest.current.name); }, [session]);
      const pollFailures = React.useRef(0);
      React.useEffect(() => {
        if (!pending) return;
        const timer = setTimeout(async () => {
          try {
            const next = await call(`${route}?sessionId=${encodeURIComponent(session)}&device=${encodeURIComponent(device.name)}`);
            if (typeof next.status !== 'string') throw fail('badResponse');
            pollFailures.current = 0;
            if (next.status === 'authorized') setAdded(next.login || true);
            else setDevice(d => d && { ...d, status: next.status });
          } catch (e) {
            // One lost request must not end the sign-in. Try twice more before giving up.
            if (++pollFailures.current < 3 && e?.key !== 'not-found') { setDevice(d => d && { ...d }); return; }
            setDevice(d => d && { ...d, status: e?.key === 'not-found' ? 'not-found' : 'error' });
          }
        }, Math.min(Math.max(Number(device.interval) || 5, 0.01), 60) * 1000);
        return () => clearTimeout(timer);
      }, [device, session, pending]);
      // The countdown ticks once a second while the code is valid.
      React.useEffect(() => {
        if (!pending || !device?.expiresAt) return;
        const timer = setTimeout(() => setNow(Date.now()), 1000);
        return () => clearTimeout(timer);
      }, [pending, now]);

      const body = children => h('div', { className: 'lghc-body' }, ...children);
      if (added) return body([
        error ? h('div', { key: 'e', className: 'lghc-alert', role: 'alert', style: { margin: '0 0 12px' } }, icons.alert(), error) : null,
        h(Added, { key: 'a', title: t('added'), sub: typeof added === 'string' ? t('addedAs') + ' ' + added : null, primary: t('useNow'), onPrimary: useNow, secondary: t('backToList'), onSecondary: () => go('list'), busy }),
      ]);

      const seconds = device?.expiresAt ? Math.max(0, Math.ceil((device.expiresAt - now) / 1000)) : null;
      return body([h('form', { key: 'f', onSubmit: e => { e.preventDefault(); submit(); } },
        h('div', { className: 'lghc-field' },
          h('label', { className: 'lghc-label', htmlFor: 'lghc-name' }, h('span', null, t('name'))),
          h('input', { id: 'lghc-name', className: 'lghc-input', value: name, disabled: locked, autoComplete: 'off', spellCheck: false, placeholder: 'work', onChange: e => setName(e.target.value) }),
          h('div', { className: 'lghc-hint' + (name && !nameOk ? ' lghc-hint-error' : taken ? ' lghc-hint-warn' : '') }, taken ? t('nameTaken') : name && !nameOk ? t('bad-name') : t('nameHint'))),
        h('div', { className: 'lghc-field' },
          h('span', { className: 'lghc-label', id: 'lghc-method' }, h('span', null, t('method'))),
          h('div', { ref: segRef, className: 'lghc-seg', role: 'radiogroup', 'aria-labelledby': 'lghc-method',
              onKeyDown: e => { const next = arrowFocus(e, segRef, '[role=radio]'); if (next) next.click(); } },
            Object.entries(METHODS).map(([key, label]) => h('button', { key, type: 'button', role: 'radio', className: 'lghc-seg-btn', 'aria-checked': view === key ? 'true' : 'false', tabIndex: view === key ? 0 : -1, disabled: locked && view !== key,
                onClick: () => { if (!locked) { setView(key); setError(''); } } },
              t(label), key === 'device' ? h('span', { className: 'lghc-tag' }, t('recommended')) : null)))),
        view === 'pat' ? h('div', { className: 'lghc-field' },
          h('label', { className: 'lghc-label', htmlFor: 'lghc-token' }, h('span', null, t('token')), h('a', { className: 'lghc-link lghc-hint', href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener noreferrer' }, t('createToken'), ' ', icons.external())),
          h('div', { className: 'lghc-input-wrap' },
            h('input', { id: 'lghc-token', className: 'lghc-input lghc-input-trailing', type: show ? 'text' : 'password', value: token, disabled: !!busy, autoComplete: 'off', spellCheck: false, placeholder: t('tokenPlaceholder'), onChange: e => setToken(e.target.value) }),
            h('button', { className: 'lghc-input-btn', type: 'button', 'aria-label': t(show ? 'hideToken' : 'showToken'), title: t(show ? 'hideToken' : 'showToken'), onClick: () => setShow(v => !v) }, show ? icons.eyeOff() : icons.eye())),
          h('div', { className: 'lghc-hint' }, t('patTip'))) : null,
        view === 'ssh' && publicKey ? h('div', null,
          h('div', { className: 'lghc-field' },
            h('span', { className: 'lghc-label' }, h('span', null, t('publicKey'))),
            h('code', { ref: codeRef, className: 'lghc-code' }, publicKey),
            h('div', { className: 'lghc-row' },
              h('button', { className: 'lghc-btn lghc-btn-sm', type: 'button', onClick: () => copy(publicKey, 'key') }, icons.copy(), copied === 'key' ? t('copied') : t('copy')),
              h('a', { className: 'lghc-link', href: 'https://github.com/settings/ssh/new', target: '_blank', rel: 'noopener noreferrer' }, t('addKey'), ' ', icons.external()))),
          h('p', { className: 'lghc-tip' }, icons.info(), t('sshTip')),
          h('div', { className: 'lghc-row' },
            h('button', { className: 'lghc-btn lghc-btn-primary', type: 'button', disabled: !!busy, onClick: useNow }, t('useNow')),
            h('button', { className: 'lghc-btn', type: 'button', onClick: () => go('list') }, t('finish')))) : null,
        view === 'ssh' && !publicKey ? h('div', { className: 'lghc-row' }, h('button', { className: 'lghc-btn lghc-btn-primary', type: 'submit', disabled: !canSubmit }, busy ? t('loading') : t('generate'))) : null,
        view === 'device' && device ? h('div', null,
          h('div', { className: 'lghc-codebox' },
            h('span', { className: 'lghc-hint' }, t('code')),
            h('code', { ref: codeRef, className: 'lghc-code-big' }, device.userCode || '…'),
            h('div', { className: 'lghc-row', style: { justifyContent: 'center' } },
              h('button', { className: 'lghc-btn', type: 'button', 'aria-label': t('copyCode'), onClick: () => copy(device.userCode, 'code') }, copied === 'code' ? icons.check(14) : icons.copy(), copied === 'code' ? t('copied') : t('copyCode')),
              h('a', { className: 'lghc-btn lghc-btn-primary', href: device.verificationUri, target: '_blank', rel: 'noopener noreferrer' }, t('openGithub'), ' ', icons.external()))),
          pending ? h('ol', { className: 'lghc-steps' }, ['step1', 'step2', 'step3'].map((k, i) => h('li', { key: k }, h('b', null, String(i + 1)), t(k)))) : null,
          h('div', { className: 'lghc-status', role: 'status' },
            pending ? h('span', { className: 'lghc-spin' }, icons.spinner()) : icons.alert(),
            h('span', null, pending ? t('waiting') : t(device.status)),
            pending && seconds !== null ? h('span', { className: 'lghc-status-end', 'aria-label': t('expiresIn') + ' ' + remaining(seconds) }, remaining(seconds)) : null),
          h('div', { className: 'lghc-row', style: { marginTop: 12, justifyContent: 'flex-end' } },
            pending ? h('button', { className: 'lghc-btn', type: 'button', onClick: async () => { await cancel(device.name); setDevice(null); } }, t('cancelSignIn'))
              : h('button', { className: 'lghc-btn lghc-btn-primary', type: 'button', disabled: !!busy, onClick: () => startDevice(device.name) }, t('again')))) : null,
        view === 'device' && !device ? h('div', null, h('p', { className: 'lghc-tip' }, icons.info(), t('deviceTip')), h('div', { className: 'lghc-row' }, h('button', { className: 'lghc-btn lghc-btn-primary', type: 'submit', disabled: !canSubmit }, busy ? t('loading') : t('start')))) : null,
        view === 'pat' ? h('div', { className: 'lghc-row' }, h('button', { className: 'lghc-btn lghc-btn-primary', type: 'submit', disabled: !canSubmit || !token.trim() }, busy ? t('loading') : t('saveToken'))) : null,
        error ? h('div', { className: 'lghc-alert', role: 'alert' }, icons.alert(), error) : null)]);
    }

    function Manager({ t, session, data, change, view, go, report, error }) {
      const alert = error ? h('div', { key: 'alert', className: 'lghc-alert', role: 'alert', style: { margin: '10px 14px 0' } }, icons.alert(), error) : null;
      return h('div', { key: view, style: { display: 'contents' } }, alert,
        view === 'list' ? h(ProfileList, { t, data, change, go, report }) : h(AddPanel, { t, session, data, change, go }));
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, { en, zh }), 'GitHub connector translations');
        ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, id: 'github-profile', order: 5, locale: ns,
          inject: session => ({ session }) },
          props => h(Panel, { ...props, key: props.session })));
      },
    };
  },
});
