import { createApi, route } from './api.mjs';

export const inject = ['commands', 'shellEnv'];
export function apply(ctx) {
  const namespace = ctx.get('profileContext')?.dir || 'default';
  const api = createApi(namespace);
  ctx.commands.register({
    name: 'github-profile', description: 'List GitHub profiles or select one for this session.',
    recordInput: false, input: { hint: 'list | select NAME | clear' },
    handler({ agent, rawInput }) {
      try {
        const session = agent.session.header.id;
        const parts = rawInput.trim().split(/\s+/);
        if (parts[0] === 'select' && parts.length === 2) {
          if (!api.state(session).profiles.some(p => p.name === parts[1])) return { kind: 'error', text: 'Profile not found. Refresh the list after setup.' };
          api.select(session, parts[1]);
        } else if (parts[0] === 'clear' && parts.length === 1) api.select(session, null);
        else if (!(parts.length === 1 && ['', 'list'].includes(parts[0]))) return { kind: 'error', text: 'Use list, select NAME, or clear. Never enter a credential here.' };
        return { kind: 'success', text: JSON.stringify(api.state(session)) };
      } catch {
        return { kind: 'error', text: 'Cannot use GitHub profiles. Check the connector directory and its permissions on the DSH host.' };
      }
    }
  });
  // The browser reads, selects and creates profiles here. Request bodies never reach the session log.
  ctx.inject(['connection'], scoped => {
    scoped.effect(() => {
      const dispose = scoped.connection.fetch.register({ path: route, methods: ['GET', 'POST'], requestBody: 'buffered', fetch: api.handle });
      const sweep = setInterval(() => api.forgetFinished(), 60000);
      return () => { clearInterval(sweep); return dispose(); };
    }, 'github connector: profile route');
    scoped.effect(() => () => api.dispose(), 'github connector: sign-in flows');
  });
  ctx.inject(['systemPrompt'], scoped => {
    scoped.systemPrompt.section({ name: 'local:github-connector', order: 470, text: 'For GitHub operations, use the normal shell tool with the connector runner: node "$DSH_GITHUB_RUNNER" git ls-remote OWNER/REPO, git clone OWNER/REPO [DIRECTORY], git fetch OWNER/REPO, git push OWNER/REPO BRANCH, or gh whoami. These use the session\'s selected profile; put --profile NAME first to use another one. Before cloning a repository, run node "$DSH_GITHUB_RUNNER" resolve OWNER/REPO. If it names a profile, use it with --profile and tell the user which one in a few words. If profile is null, ask the user to choose among its candidates, or to set up a profile when there are none. node "$DSH_GITHUB_RUNNER" profiles lists profiles, and assign SESSION_ID NAME sets the profile of a session you created. Ordinary git and gh do not use these profiles. Never read or print connector secrets or bypass a sandbox denial.' });
  });
  ctx.shellEnv.register({ name: 'github-connector', variables: {
    DSH_GITHUB_RUNNER: { description: 'Run GitHub operations with a connector profile: node "$DSH_GITHUB_RUNNER" [--profile NAME] git|gh ..., or profiles, resolve OWNER/REPO, assign SESSION_ID NAME.' },
    DSH_GITHUB_NAMESPACE: { description: 'DSH profile namespace for the GitHub session selection.' },
  }, resolve: ({ agent }) => agent ? { DSH_GITHUB_RUNNER: api.runner, DSH_GITHUB_NAMESPACE: namespace } : {} });
}
