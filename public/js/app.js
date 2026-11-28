import { api, get, post, setUnauthorizedHandler } from './api.js'
import { $, $$, html, icon, raw, toastError } from './ui.js'

const ROUTES = [
  { path: '/', label: 'Overview', icon: 'overview', view: () => import('./views/overview.js'), group: 'Workspace' },
  { path: '/google', label: 'Google Maps Discovery', short: 'Google', icon: 'map', view: () => import('./views/google.js'), group: 'Discover' },
  { path: '/jiji', label: 'Jiji Discovery', short: 'Jiji', icon: 'tag', view: () => import('./views/jiji.js'), group: 'Discover' },
  { path: '/leads', label: 'All Business Leads', short: 'Leads', icon: 'list', view: () => import('./views/leads.js'), group: 'Leads' },
  { path: '/saved', label: 'Saved Leads', short: 'Saved', icon: 'star', view: () => import('./views/leads.js'), props: { saved: true }, group: 'Leads' },
  { path: '/website-checker', label: 'Website Checker', short: 'Websites', icon: 'globe', view: () => import('./views/website.js'), group: 'Leads' },
  { path: '/ai', label: 'AI Lead Intelligence', short: 'AI', icon: 'spark', view: () => import('./views/ai.js'), group: 'Leads' },
  { path: '/outreach', label: 'WhatsApp Outreach', short: 'WhatsApp', icon: 'chat', view: () => import('./views/outreach.js'), group: 'Sell' },
  { path: '/pipeline', label: 'CRM Pipeline', short: 'Pipeline', icon: 'pipeline', view: () => import('./views/pipeline.js'), group: 'Sell' },
  { path: '/analytics', label: 'Analytics & Reports', short: 'Analytics', icon: 'chart', view: () => import('./views/analytics.js'), group: 'Sell' },
  { path: '/settings', label: 'Settings & API', short: 'Settings', icon: 'settings', view: () => import('./views/settings.js'), group: 'System' },
]
const MOBILE = ['/', '/google', '/leads', '/outreach']

export const state = { user: null, status: null }
let cleanup = null
let navToken = 0

export function navigate(path, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', path)
  else history.pushState({}, '', path)
  render()
}

function shell() {
  const groups = [...new Set(ROUTES.map((r) => r.group))]
  $('#root').innerHTML = html`
    <div class="app" id="app">
      <aside class="sidebar" aria-label="Main navigation">
        <div class="brand"><strong>PROSPECTING HQ</strong><span>Baiden Creatives</span></div>
        <nav class="nav">
          ${groups.map(
            (g) => html`<div class="nav-label">${g}</div>
              ${ROUTES.filter((r) => r.group === g).map((r) => html`<a href="${r.path}" data-link>${raw(icon(r.icon))}<span>${r.label}</span></a>`)}`,
          )}
        </nav>
        <div class="sidebar-foot">
          <div id="mode-line" class="small"></div>
          <div class="row between" style="margin-top:8px"><span>${state.user?.username ?? ''}</span><button id="logout">Sign out</button></div>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <div class="row"><button class="btn btn-ghost btn-icon menu-btn" id="menu" aria-label="Open menu">${raw(icon('menu'))}</button><span class="crumb" id="crumb"></span></div>
          <div class="right" id="topbar-right"></div>
        </header>
        <main class="view" id="view"></main>
      </div>
      <nav class="mobile-nav" aria-label="Quick navigation">
        ${MOBILE.map((p) => {
          const r = ROUTES.find((x) => x.path === p)
          return html`<a href="${r.path}" data-link>${raw(icon(r.icon))}<span>${r.short ?? r.label}</span></a>`
        })}
        <button id="more">${raw(icon('more'))}<span>More</span></button>
      </nav>
    </div>`
  $('#menu').addEventListener('click', () => $('#app').classList.add('nav-open'))
  $('#more').addEventListener('click', () => $('#app').classList.add('nav-open'))
  $('#app').addEventListener('click', (e) => {
    if (e.target === $('#app') || e.target.closest('.sidebar a')) $('#app').classList.remove('nav-open')
  })
  $('#logout').addEventListener('click', async () => {
    await post('/auth/logout').catch(() => {})
    state.user = null
    showLogin()
  })
  refreshStatus()
}

export async function refreshStatus() {
  try {
    state.status = await get('/settings/status')
    const s = state.status
    const line = $('#mode-line')
    if (line)
      line.innerHTML = html`<span class="dot ${s.google.configured ? 'on' : 'off'}"></span> Google ${s.google.configured ? 'live' : 'demo mode'} &nbsp;
        <span class="dot ${s.gemini.configured ? 'on' : 'off'}"></span> Gemini ${s.gemini.configured ? 'on' : 'off'}`
  } catch {
    /* status is informational */
  }
  return state.status
}

async function render() {
  if (!state.user) return
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const route = ROUTES.find((r) => r.path === path) ?? ROUTES[0]
  if (!$('#view')) shell()
  $$('a[data-link]').forEach((a) => a.setAttribute('aria-current', a.getAttribute('href') === route.path ? 'page' : 'false'))
  $('#crumb').textContent = route.label
  document.title = `${route.label} · Prospecting HQ`
  $('#topbar-right').innerHTML = ''
  cleanup?.()
  cleanup = null
  // Fresh container per page so event listeners never accumulate between views.
  const old = $('#view')
  const view = old.cloneNode(false)
  old.replaceWith(view)
  view.innerHTML = '<div class="loading"><span class="spinner"></span></div>'
  const token = ++navToken
  try {
    const mod = await route.view()
    if (token !== navToken) return
    view.innerHTML = ''
    cleanup = (await mod.default(view, { ...route.props, query: new URLSearchParams(location.search) })) || null
  } catch (e) {
    if (token !== navToken) return
    view.innerHTML = html`<div class="banner bad">Could not load this page: ${e.message}</div>`
    console.error(e)
  }
  window.scrollTo(0, 0)
}

function showLogin(message) {
  cleanup?.()
  $('#root').innerHTML = html`
    <div class="login">
      <form class="card stack" id="login-form" novalidate>
        <div><h1>PROSPECTING HQ</h1><p class="muted small">Baiden Creatives</p></div>
        ${message ? html`<div class="banner info">${message}</div>` : ''}
        <label class="field"><span>Username</span><input class="input" name="username" autocomplete="username" autocapitalize="none" required /></label>
        <label class="field"><span>Password</span><input class="input" type="password" name="password" autocomplete="current-password" required /></label>
        <div class="banner bad" id="login-error" hidden></div>
        <button class="btn btn-primary" type="submit">Sign in</button>
      </form>
    </div>`
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const f = new FormData(e.target)
    const btn = e.target.querySelector('button')
    btn.disabled = true
    try {
      const r = await post('/auth/login', { username: f.get('username'), password: f.get('password') })
      state.user = r.user
      shell()
      render()
    } catch (err) {
      $('#login-error').textContent = err.message
      $('#login-error').hidden = false
      btn.disabled = false
    }
  })
  $('input[name=username]').focus()
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]')
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return
  e.preventDefault()
  navigate(a.getAttribute('href'))
})
window.addEventListener('popstate', render)
setUnauthorizedHandler(() => {
  if (state.user) {
    state.user = null
    showLogin('Your session has ended. Please sign in again.')
  }
})

;(async function boot() {
  try {
    const r = await api('/auth/me')
    state.user = r.user
    shell()
    render()
  } catch (e) {
    if (e.status === 401) showLogin()
    else {
      $('#root').innerHTML = html`<div class="login"><div class="card stack"><h1>PROSPECTING HQ</h1><div class="banner bad">${e.message}</div><button class="btn" onclick="location.reload()">Try again</button></div></div>`
      toastError(e)
    }
  }
})()
