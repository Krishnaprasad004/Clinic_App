import { createServerFn } from '@tanstack/react-start'
import { callMarketingMCP } from '../lib/mcp-clients'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PostContent {
  headline: string
  subheadline: string
  caption: string
  hashtags: string[]
  cta: string
}

export interface ComplianceResult {
  compliance: 'approved' | 'flagged' | 'unchecked'
  flags: string[]
}

export interface CalendarDay {
  day_num: number
  date: string
  theme: string
  treatment: string
}

export interface ContentCalendar {
  days: CalendarDay[]
}

// ---------------------------------------------------------------------------
// generatePostContent
// ---------------------------------------------------------------------------

export const generatePostContent = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => raw as { treatment: string; channel: string; theme: string; offer?: string })
  .handler(async ({ data }): Promise<PostContent | null> => {
    const { treatment, channel, theme, offer } = data
    const result = await callMarketingMCP('generate_content', {
      vehicle: treatment,
      channel,
      theme,
      ...(offer ? { offer } : {}),
    })
    return result as PostContent
  })

// ---------------------------------------------------------------------------
// checkPostCompliance
// ---------------------------------------------------------------------------

export const checkPostCompliance = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => raw as { caption: string; hashtags: string[]; channel: string })
  .handler(async ({ data }): Promise<ComplianceResult> => {
    const { caption, hashtags, channel } = data
    try {
      const result = await callMarketingMCP('check_compliance', { caption, hashtags, channel })
      return result as ComplianceResult
    } catch (err) {
      console.error('[Marketing MCP] checkPostCompliance error:', err)
      return { compliance: 'unchecked', flags: [] }
    }
  })

// ---------------------------------------------------------------------------
// planContentCalendar
// ---------------------------------------------------------------------------

export const planContentCalendar = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => raw as {
    campaign_name: string
    goal: string
    start_date: string
    end_date: string
    treatments: string[]
  })
  .handler(async ({ data }): Promise<ContentCalendar | null> => {
    const { campaign_name, goal, start_date, end_date, treatments } = data
    try {
      const result = await callMarketingMCP('plan_campaign', {
        campaign_name,
        campaign_type: 'social',
        goal,
        start_date,
        end_date,
        vehicles: treatments,
      }) as { days: Array<{ day_num: number; date: string; theme: string; vehicle: string }> }

      return {
        days: result.days.map(({ vehicle, ...rest }) => ({
          ...rest,
          treatment: vehicle,
        })),
      }
    } catch (err) {
      console.error('[Marketing MCP] planContentCalendar error:', err)
      return null
    }
  })
