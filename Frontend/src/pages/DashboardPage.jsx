import { useState, useEffect } from 'react'
import { api } from '../utils/api'
import { StateBadge, RiskBar } from '../components/StateBadge'
import { useWebSocket } from '../hooks/useWebSocket'
import { useAuth } from '../context/AuthContext'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { styles } from '../style'

// Show longer durations in hours and minutes, retaining seconds when useful.
const formatDuration = (minutes) => {
  const totalSeconds = Math.max(0, Math.round((Number(minutes) || 0) * 60))
  const hours = Math.floor(totalSeconds / 3600)
  const mins = Math.floor((totalSeconds % 3600) / 60)
  const secs = totalSeconds % 60
  return [hours && `${hours}h`, mins && `${mins}m`, secs && `${secs}s`].filter(Boolean).join(' ') || '0s'
}

const formatDay = (date) => new Date(date).toLocaleDateString('en-IN', {
  weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata'
})
const formatTime = (date) => new Date(date).toLocaleTimeString('en-IN', {
  hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
})

const StatCard = ({ label, value, sub, accent }) => (
  <div className={`${styles.card} flex flex-col justify-between min-h-[140px]`}>
    <p className="text-xs font-bold text-slate-400 tracking-wider uppercase mb-2">{label}</p>
    <div className="mt-auto">
      <p className={`text-4xl font-bold tracking-tight ${accent || 'text-white'}`}>{value}</p>
      {sub && <div className="mt-3 text-sm font-medium text-slate-500">{sub}</div>}
    </div>
  </div>
)

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth()
  const [selected,   setSelected]   = useState(null)
  const { sessionUpdate } = useWebSocket()
  const queryClient = useQueryClient()
  const isParent = !authLoading && user?.role === 'parent'

  // Fetch children
  const { data: childrenResponse } = useQuery({
    queryKey: ['children'],
    queryFn: api.getChildren,
    enabled: isParent
  })
  const children = childrenResponse?.data || []

  // Auto-select first child
  useEffect(() => {
    if (children.length > 0 && !selected) {
      setSelected(children[0]._id)
    }
  }, [children, selected])

  // Fetch Dashboard
  const { data: dashboardResponse, isLoading: dashboardLoading } = useQuery({
    queryKey: ['dashboard', selected],
    queryFn: () => api.getDashboard(selected),
    enabled: isParent && !!selected
  })
  const dashboard = dashboardResponse?.data || null

  // Fetch Weekly
  const { data: weeklyResponse, isLoading: weeklyLoading, isError: weeklyError } = useQuery({
    queryKey: ['dashboardWeekly', selected],
    queryFn: () => api.getDashboardWeekly(selected),
    enabled: isParent && !!selected
  })
  const barData = weeklyResponse?.data?.dailyBreakdown || []

  // Refresh dashboard when WS pushes a session update for selected child
  useEffect(() => {
    if (isParent && sessionUpdate?.userId === selected) {
      queryClient.invalidateQueries({ queryKey: ['dashboard', selected] })
      queryClient.invalidateQueries({ queryKey: ['dashboardWeekly', selected] })
    }
  }, [sessionUpdate, selected, isParent, queryClient])

  const loading = dashboardLoading

  const riskColor = (risk) => risk >= 70 ? 'text-red-400' : risk >= 40 ? 'text-amber-400' : 'text-emerald-400'
  const trendColor = (t) => t > 0 ? 'text-red-400' : 'text-emerald-400'

  return (
    <div className="flex-1 overflow-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className={styles.heading2}>Hi, {user?.name?.split(' ')[0] || 'there'}</h1>
          <p className="text-sm text-slate-400 mt-1">{new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long' })}</p>
        </div>
        {/* Child selector */}
        {children.length > 1 && (
          <select className={`${styles.inputField} w-auto text-sm`} value={selected || ''} onChange={e => setSelected(e.target.value)}>
            {children.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        )}
      </div>

      {children.length === 0 && (
        <div className={`${styles.card} text-center py-20 border-dashed border-surface-variant/50`}>
          <p className="text-slate-400 text-sm font-medium">No children linked yet.</p>
          <p className="text-slate-500 text-xs mt-2">Go to Children → Link Child to get started.</p>
        </div>
      )}

      {dashboard && !loading && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
            <StatCard label="Play time today" value={formatDuration(dashboard.todayPlayTime)} sub={`${dashboard.sessionCount} sessions`} />
            <StatCard label="Addiction risk"  value={`${dashboard.addictionRisk}/100`}
              sub="Risk from latest session"
              accent={riskColor(dashboard.addictionRisk)} />
            <StatCard label="Predicted state" value={dashboard.state || 'Unknown'}
              sub={<StateBadge state={dashboard.state} />} />
            <StatCard label="Weekly trend"    value={`${dashboard.trend >= 0 ? '+' : ''}${formatDuration(Math.abs(dashboard.trend))}`}
              accent={trendColor(dashboard.trend)} sub="vs oldest day this week" />
            <StatCard label="Night sessions"  value={dashboard.nightSessions}
              accent={dashboard.nightSessions > 0 ? 'text-brand-400' : 'text-slate-100'}
              sub="12AM – 4AM" />
          </div>

          {/* Risk bar */}
          <div className={`${styles.card} mt-6`}>
            <p className="text-xs font-bold text-slate-400 tracking-wider uppercase mb-4">Addiction risk score</p>
            <RiskBar value={dashboard.addictionRisk} />
          </div>

          {/* Bar chart */}
          <div className={`${styles.card} mt-6`}>
            <p className="text-xs font-bold text-slate-400 tracking-wider uppercase mb-6">Play time this week</p>
            {barData.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={barData} barSize={36} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <XAxis dataKey="day" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} tickMargin={8} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} tickMargin={8} unit="m" width={50} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{ 
                      backgroundColor: '#09090b',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                      padding: '12px 16px',
                      boxShadow: '0 20px 40px rgba(0,0,0,0.8)'
                    }}
                    itemStyle={{ color: '#f8fafc', fontWeight: 600, fontSize: '14px', padding: 0 }}
                    labelStyle={{ color: '#94a3b8', fontSize: '12px', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}
                    formatter={(v) => [formatDuration(v), 'Play time']}
                  />
                  <Bar dataKey="min" radius={[6,6,0,0]}>
                    {barData.map((d, i) => (
                      <Cell key={i} fill={i === barData.length-1 ? '#4f46e5' : '#222a3d'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-48 flex items-center justify-center text-slate-500 text-sm font-medium">
                No playtime data available for this week.
              </div>
            )}
          </div>

          {/* Detailed activity grouped by day, using the same seven IST days as the chart. */}
          <section className={`${styles.card} mt-6`} aria-labelledby="weekly-sessions-heading">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
              <div>
                <h2 id="weekly-sessions-heading" className="text-sm font-bold text-slate-100">Sessions from the past 7 days</h2>
                <p className="text-xs text-slate-400 mt-1">Select a day to see session times and predictions · India time</p>
              </div>
              <span className="text-xs text-slate-400">{formatDuration(barData.reduce((sum, day) => sum + (day.min || 0), 0))} total</span>
            </div>
            {weeklyLoading ? <p className="text-sm text-slate-400">Loading weekly sessions…</p> : weeklyError ? (
              <p className="text-sm text-red-300" role="alert">Could not load weekly sessions. Please refresh and try again.</p>
            ) : barData.length === 0 ? (
              <p className="text-sm text-slate-400">No weekly activity is available.</p>
            ) : (
              <div className="space-y-2">
                {[...barData].reverse().map((day, index) => (
                  <details key={day.date || `${day.day}-${index}`} className="group rounded-xl border border-surface-variant/50 bg-surface-variant/10" open={index === 0 ? true : undefined}>
                    <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm list-none">
                      <span className="font-semibold text-slate-200">{day.date ? formatDay(day.date) : day.day}{index === 0 && <span className="ml-2 text-xs text-brand-300">Today</span>}</span>
                      <span className="flex items-center gap-3 text-xs text-slate-400"><span>{day.sessions?.length || 0} sessions · {formatDuration(day.min)}</span><span aria-hidden="true" className="group-open:rotate-180 transition-transform">⌄</span></span>
                    </summary>
                    <div className="border-t border-surface-variant/40 px-4 py-3">
                      {day.sessions?.length ? <ul className="divide-y divide-surface-variant/40">
                        {day.sessions.map(session => <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                          <div><p className="text-sm font-medium text-slate-200">{formatTime(session.start)} – {formatTime(session.end)}</p><p className="text-xs text-slate-400 mt-1">{formatDuration(session.duration)} · Risk {session.prediction?.addictionRisk ?? 0}/100</p></div>
                          <StateBadge state={session.prediction?.state || 'Unknown'} />
                        </li>)}
                      </ul> : <p className="text-xs text-slate-500">No sessions recorded on this day.</p>}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>

          {/* Active alerts */}
          {(dashboard.alerts?.addictionAlert || dashboard.alerts?.nightGamingAlert || dashboard.alerts?.playtimeLimitExceeded) && (
            <div className={`${styles.card} mt-6 space-y-3`}>
              <p className="text-xs font-bold text-slate-400 tracking-wider uppercase mb-4">Active alerts</p>
              {dashboard.alerts.addictionAlert && (
                <div className="flex items-center gap-4 p-4 bg-red-950/20 border border-red-500/20 rounded-xl">
                  <div className="w-2.5 h-2.5 bg-red-500 rounded-full pulse-dot flex-shrink-0" />
                  <p className="text-sm font-medium text-red-300">High addiction risk detected</p>
                </div>
              )}
              {dashboard.alerts.playtimeLimitExceeded && (
                <div className="flex items-center gap-4 p-4 bg-amber-950/20 border border-amber-500/20 rounded-xl">
                  <div className="w-2.5 h-2.5 bg-amber-500 rounded-full pulse-dot flex-shrink-0" />
                  <p className="text-sm font-medium text-amber-300">Daily playtime limit exceeded</p>
                </div>
              )}
              {dashboard.alerts.nightGamingAlert && (
                <div className="flex items-center gap-4 p-4 bg-brand-950/20 border border-brand-500/20 rounded-xl">
                  <div className="w-2.5 h-2.5 bg-brand-400 rounded-full pulse-dot flex-shrink-0" />
                  <p className="text-sm font-medium text-brand-300">Night gaming detected</p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className={styles.spinner} />
        </div>
      )}
    </div>
  )
}
