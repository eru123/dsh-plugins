import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { HarnessError } from '@deepseek-ai/dsh-llm'
export const name = 'probe'
export const inject = ['agents']
export const Config = z.object({ note: z.string().default('probe').volatile() })
export function apply(ctx, config) {
  console.log('[probe] resolved OK: Context=', typeof Context, 'defineTool=', typeof defineTool, 'HarnessError=', typeof HarnessError, 'note=', config.note.get())
}
