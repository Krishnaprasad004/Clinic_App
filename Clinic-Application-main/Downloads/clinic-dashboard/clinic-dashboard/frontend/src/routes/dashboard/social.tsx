import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Card, CardHeader } from '#/components/ui/Card'
import { PageHeader } from '#/components/ui/PageHeader'
import { platformStats } from '#/data/mock'
import { PLATFORMS_META } from '#/data/types'
import type { Platform } from '#/data/types'

export const Route = createFileRoute('/dashboard/social')({
  component: SocialPage,
})

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PLATFORM_EXT: Record<Platform, { handle: string; connected: boolean }> = {
  instagram: { handle: '@vigneshclinic',           connected: true  },
  facebook:  { handle: 'Vignesh Hair & Skin',      connected: true  },
  google:    { handle: 'Vignesh Clinic, T. Nagar', connected: true  },
  whatsapp:  { handle: '+91 98765 43210',           connected: true  },
  youtube:   { handle: 'Not connected',             connected: false },
}

// ---------------------------------------------------------------------------
// Canvas: sparkline
// ---------------------------------------------------------------------------

function Sparkline({ seed, color }: { seed: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const W = cv.offsetWidth || 180, H = 30
    const dpr = window.devicePixelRatio || 1
    cv.width = W * dpr; cv.height = H * dpr
    ctx.scale(dpr, dpr)
    let v = 40 + seed * 7
    const vals: number[] = []
    for (let i = 0; i < 14; i++) { v += Math.sin(i * 0.9 + seed) * 6 + 1.2; vals.push(v) }
    const mn = Math.min(...vals), mx = Math.max(...vals)
    const norm = vals.map(n => (n - mn) / (mx - mn || 1))
    ctx.beginPath()
    norm.forEach((n, i) => {
      const x = (i / 13) * W, y = H - n * (H - 4) - 2
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
    })
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke()
    const lx = W - 1, ly = H - norm[13] * (H - 4) - 2
    ctx.beginPath(); ctx.arc(lx, ly, 2.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill()
  }, [seed, color])
  return <canvas ref={ref} style={{ width: '100%', height: '30px', display: 'block' }} />
}

// ---------------------------------------------------------------------------
// Canvas: reach chart
// ---------------------------------------------------------------------------

function ReachChart() {
  const ref = useRef<HTMLCanvasElement>(null)
  const draw = useCallback(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const rect = cv.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    cv.width = rect.width * dpr; cv.height = 200 * dpr
    ctx.scale(dpr, dpr)
    const W = rect.width, H = 200
    ctx.clearRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(127,127,150,0.15)'; ctx.lineWidth = 1
    for (let i = 0; i <= 3; i++) {
      const y = 20 + i * ((H - 40) / 3)
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
    }
    let v = 900
    const vals: number[] = []
    for (let i = 0; i < 7; i++) { v += Math.sin(i * 1.3) * 220 + 260; vals.push(Math.max(300, v)) }
    const mn = Math.min(...vals) * 0.9, mx = Math.max(...vals) * 1.05
    const pts = vals.map((val, i) => ({ x: (i / 6) * W, y: H - 20 - ((val - mn) / (mx - mn)) * (H - 40) }))
    const brand = '#4f46e5'
    const grad = ctx.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, brand + '33'); grad.addColorStop(1, brand + '00')
    ctx.beginPath(); ctx.moveTo(pts[0].x, H - 20)
    pts.forEach(p => ctx.lineTo(p.x, p.y))
    ctx.lineTo(pts[6].x, H - 20); ctx.closePath(); ctx.fillStyle = grad; ctx.fill()
    ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))
    ctx.strokeStyle = brand; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke()
    const last = pts[6]
    ctx.beginPath(); ctx.arc(last.x, last.y, 4, 0, Math.PI * 2); ctx.fillStyle = brand; ctx.fill()
    ctx.beginPath(); ctx.arc(last.x, last.y, 7, 0, Math.PI * 2); ctx.strokeStyle = brand + '55'; ctx.lineWidth = 2; ctx.stroke()
    ctx.fillStyle = 'rgba(127,127,150,0.8)'; ctx.font = '10.5px sans-serif'
    ;['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d, i) => { ctx.fillText(d, pts[i].x - 8, H - 4) })
  }, [])
  useEffect(() => {
    draw()
    window.addEventListener('resize', draw)
    return () => window.removeEventListener('resize', draw)
  }, [draw])
  return <canvas ref={ref} style={{ width: '100%', height: '200px', display: 'block' }} />
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function SocialPage() {
  const [rangeTab, setRangeTab] = useState<'7d' | '30d' | '90d'>('7d')

  const engRows: Array<{ platform: Platform; pct: number }> = [
    { platform: 'instagram', pct: 6.8 },
    { platform: 'whatsapp',  pct: 5.1 },
    { platform: 'facebook',  pct: 3.4 },
    { platform: 'google',    pct: 2.2 },
  ]
  const maxEng = 6.8

  const recentPosts = [
    { text: '3-month PRP hair regrowth — before & after',  platforms: ['instagram', 'facebook'] as Platform[], date: 'Jul 5', views: '12.4k', eng: '6.8%' },
    { text: 'Monsoon skin care: 5 tips from Dr. Anjali',   platforms: ['instagram', 'google']   as Platform[], date: 'Jul 4', views: '8.1k',  eng: '4.2%' },
    { text: 'Festive offer: 20% off laser session',        platforms: ['facebook', 'whatsapp']  as Platform[], date: 'Jul 2', views: '5.6k',  eng: '5.0%' },
  ]

  return (
    <div>
      <PageHeader
        title="Social"
        description="Every channel you've connected, and how it's performing."
      />

      <div className="flex flex-col gap-5">
        {/* Platform cards */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {platformStats.map((stat, i) => {
            const meta = PLATFORMS_META[stat.platform]
            const ext  = PLATFORM_EXT[stat.platform]
            return (
              <div key={stat.platform} className="flex flex-col gap-2 rounded-2xl border border-line-200 bg-white p-4 shadow-sm">
                <div className="flex items-start gap-2">
                  <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] text-xs font-bold text-white" style={{ backgroundColor: meta.color }}>
                    {meta.initial}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-ink-900">{meta.label}</div>
                    <div className="truncate text-[10.5px] text-ink-300">{ext.handle}</div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold ${ext.connected ? 'bg-success-50 text-success-500' : 'bg-line-100 text-ink-300'}`}>
                    {ext.connected ? 'Connected' : 'Off'}
                  </span>
                </div>
                {ext.connected ? (
                  <>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-xl font-extrabold text-ink-900">{stat.followers.toLocaleString('en-IN')}</span>
                      <span className="text-[11px] font-bold text-success-500">+{stat.growth_pct}%</span>
                    </div>
                    <Sparkline seed={i} color={meta.color} />
                    <button className="w-full rounded-[10px] border border-line-200 py-1.5 text-[12px] font-bold text-ink-500 hover:border-brand-200 hover:text-brand-600">
                      Manage
                    </button>
                  </>
                ) : (
                  <>
                    <div className="mt-1 text-[11px] text-ink-300">Connect to see followers &amp; performance</div>
                    <button className="w-full rounded-[10px] bg-brand-500 py-1.5 text-[12px] font-bold text-white hover:bg-brand-600">
                      Connect
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </div>

        {/* Reach chart + Top post */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Card>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-[14.5px] font-bold text-ink-900">Reach &amp; impressions</div>
                <div className="text-[11.5px] text-ink-300">Across all connected channels</div>
              </div>
              <div className="flex gap-0.5 rounded-[10px] border border-line-200 bg-line-100/40 p-0.5">
                {(['7d', '30d', '90d'] as const).map(r => (
                  <button key={r} onClick={() => setRangeTab(r)}
                    className={`rounded-[8px] px-2.5 py-1.5 text-[11.5px] font-bold transition-colors ${rangeTab === r ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-400'}`}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <ReachChart />
          </Card>
          <Card>
            <CardHeader title="Top performing post" />
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-brand-100 bg-brand-50 p-3 text-[12.5px] leading-relaxed text-ink-900">
                "3-month PRP hair regrowth — patient before &amp; after results" 🌿
              </div>
              <div className="flex gap-5">
                {([['12.4k', 'Views'], ['840', 'Likes'], ['6.8%', 'Eng. rate']] as [string, string][]).map(([val, lab]) => (
                  <div key={lab}>
                    <div className="text-base font-extrabold text-ink-900">{val}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-ink-300">{lab}</div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>

        {/* Engagement + Performance table */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.6fr]">
          <Card>
            <CardHeader title="Engagement by platform" />
            <div className="flex flex-col gap-3">
              {engRows.map(row => {
                const meta = PLATFORMS_META[row.platform]
                return (
                  <div key={row.platform} className="grid items-center gap-2" style={{ gridTemplateColumns: '86px 1fr 40px' }}>
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-ink-700">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
                      {meta.label}
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-line-100">
                      <div className="h-full rounded-full" style={{ width: `${(row.pct / maxEng) * 100}%`, backgroundColor: meta.color }} />
                    </div>
                    <div className="text-right text-[12px] font-bold text-ink-500">{row.pct}%</div>
                  </div>
                )
              })}
            </div>
          </Card>
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <span className="text-[14.5px] font-bold text-ink-900">Recent posts performance</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-line-100">
                    {['Post', 'Platforms', 'Published', 'Views', 'Engagement'].map(h => (
                      <th key={h} className="pb-2.5 pr-3 text-left text-[11px] font-bold uppercase tracking-wide text-ink-300">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentPosts.map((post, i) => (
                    <tr key={i} className="border-b border-line-100 last:border-0">
                      <td className="max-w-[180px] py-3 pr-3 text-ink-900">{post.text}</td>
                      <td className="py-3 pr-3">
                        <div className="flex gap-1">
                          {post.platforms.map(p => (
                            <span key={p} className="h-[14px] w-[14px] rounded-[4px]" style={{ backgroundColor: PLATFORMS_META[p].color }} title={PLATFORMS_META[p].label} />
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-ink-300">{post.date}</td>
                      <td className="py-3 pr-3 font-bold text-ink-900">{post.views}</td>
                      <td className="py-3 font-bold text-success-500">{post.eng}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
