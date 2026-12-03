import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const roomId = 'a'.repeat(24)
const invite = 'b'.repeat(64)
const game = process.argv[2] === 'it' ? 'it' : 'accounting'
const it = game === 'it'
const title = it ? 'Help Desk Lockdown' : 'The Missing Balance'
const endpoint = 'https://pcsuuwbeztudktpkcatv.supabase.co/functions/v1/game'
const teams = ['Team A', 'Team B'].map(name => ({ name, points: 0, requests: [], roster: [], rosterVersion: 0 }))
const boards = []
const chat = []
const progress = { matches: {}, sorting: {}, entries: {}, evidence: [], challenged: {} }
const record = { id: 'source-1', title: 'Supplier invoice', reference: 'TEST-01', date: '2026-11-20', amount: 5000 }
const file = {
  title: 'Practice case', period: 'November 2026', bankClose: 50000, bookClose: 50000,
  bankRows: [{ ...record, id: 'bank-1' }], documents: [record], cashRows: [], findings: [],
  ...(it ? { it: { recovery: [{ id: 54, label: 'Check the cable' }, { id: 21, label: 'Reconnect the cable' }, { id: 82, label: 'Retest' }], causes: [{ id: 'connection', label: 'Local network connection' }] } } : {}),
}
let revision = 0
let created = false
let phase = 'lobby'
let round = 1
let winner = null
let teacherName = 'Teacher'
const reports = ['Technician observation', 'Retest report'].map((label, i) =>
  ({ from: 1, to: 0, card: { ...record, id: 'report-' + i, title: label, reference: 'REP-' + i } }))

function snapshot(board) {
  const teamIndex = board?.team ?? null
  return {
    revision, serverNow: Date.now(),
    state: {
      game, teacherName, phase, round, mode: 'duel', duration: 5, deadline: Date.now() + 299000, frozen: 200000, sealed: false,
      winner, resultReason: '', exchangeOpen: true, teamIndex, board,
      teams, boards, caseFile: teamIndex !== null && phase !== 'lobby' ? file : null,
      progress, duty: [], inbox: it && teamIndex === 0 && phase !== 'lobby' ? reports : [], outbound: [], decoyChoices: [], solutionSets: [], messages: [],
      chat: !board || teamIndex !== null ? chat : undefined,
    },
  }
}

function respond({ type, token, action, args = {}, options }) {
  if (type === 'hostStatus') return { needsPin: false }
  if (type === 'unlock') return { token: 'test-teacher' }
  if (type === 'hostRooms') return { rooms: created ? [{ id: roomId, mode: 'duel', phase, round }] : [] }
  if (type === 'create') {
    assert.equal(options.game, game)
    created = true
    return { roomId, ...snapshot() }
  }
  if (type === 'join') {
    const board = { id: randomUUID(), label: 'TEST-' + (boards.length + 1), team: null, slot: null, lastSeen: new Date().toISOString() }
    boards.push(board)
    revision++
    return { token: board.id, ...snapshot(board) }
  }
  const board = boards.find(item => item.id === token)
  if (type === 'sync') return snapshot(board)
  assert.equal(type, 'action')
  switch (action) {
    case 'assign':
      Object.assign(boards.find(item => item.id === args.boardId), { team: args.team, slot: args.slot })
      break
    case 'chat':
      chat.push({ id: randomUUID(), team: board?.team ?? null, text: args.text, at: Date.now() })
      break
    case 'renameTeacher':
      assert.equal(token, 'test-teacher')
      teacherName = args.name
      break
    case 'setRoster':
      Object.assign(teams[args.team], { name: args.name, roster: args.members.map(member => ({ ...member, id: randomUUID() })), rosterVersion: 1 })
      break
    case 'start':
    case 'resume':
      phase = 'playing'
      break
    case 'pause':
      phase = 'paused'
      break
    case 'match':
      assert.equal(args.memberId, teams[0].roster[0].id)
      progress.matches[args.bankId] = args.cardId
      break
    case 'checkMatches':
      assert.equal(progress.matches['bank-1'], record.id)
      teams[board.team].points = 1
      break
    case 'checkSorting':
      teams[board.team].points = 2
      break
    case 'saveRecovery':
      assert.deepEqual(args.order, [54, 21, 82])
      teams[board.team].points = 3
      progress.entries = { first: args.order[0], second: args.order[1], third: args.order[2] }
      break
    case 'attach':
      progress.evidence.push(args.cardId)
      break
    case 'verdict':
      assert.equal(args.cause, 'connection')
      assert.equal(progress.evidence.length, 2)
      winner = board.team
      phase = 'finished'
      break
    case 'restart':
      phase = 'lobby'
      winner = null
      round++
      break
    default:
      throw new Error('Unexpected action: ' + action)
  }
  revision++
  return { message: action === 'chat' ? 'Message sent' : 'Saved', ...snapshot(board) }
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname
  const mime = pathname === '/' ? 'text/html' : pathname.endsWith('.js') ? 'text/javascript' : 'text/css'
  try {
    const filename = pathname === '/' ? 'index.html' : pathname.slice(1)
    if (filename !== 'index.html' && !/^assets\/[-\w.]+$/.test(filename)) throw new Error('Unknown asset')
    response.setHeader('Content-Type', mime)
    response.end(await readFile(new URL('../dist/' + filename, import.meta.url)))
  } catch {
    response.writeHead(404).end()
  }
})

await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject))
const base = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  await context.route(endpoint, async route => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    await route.fulfill({ json: respond(route.request().postDataJSON()), headers })
  })
  await context.addInitScript(() => {
    window.testAnnouncements = []
    window.speechSynthesis.speak = utterance => window.testAnnouncements.push(utterance.text)
    const originalStart = OfflineAudioContext.prototype.startRendering
    OfflineAudioContext.prototype.startRendering = async function () {
      const audio = await originalStart.call(this)
      window.testTrackRenders = (window.testTrackRenders || 0) + 1
      window.testTrackHasSound = audio.getChannelData(0).some(sample => Math.abs(sample) > 0.03)
      return audio
    }
    const createSource = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      window.testAudioContext = this
      return createSource.call(this)
    }
  })
  const errors = []
  const open = async path => {
    const page = await context.newPage()
    page.setDefaultTimeout(15_000)
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base + path)
    return page
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const chatHeading = page => page.getByRole('heading', { name: 'Room chat', exact: true })
  const openChat = async page => {
    if (!(await chatHeading(page).isVisible())) await page.getByRole('button', { name: /Room chat/ }).click()
  }
  const send = async (page, message) => {
    await page.getByRole('textbox', { name: 'Message to everyone' }).fill(message)
    await button(page, 'Send').click()
    await page.getByRole('log').getByText(message, { exact: true }).waitFor()
    await page.waitForFunction(() => document.querySelector('.chat-compose input').value === '')
  }

  const home = await open('/')
  await home.getByRole('link', { name: /The Missing Balance/ }).waitFor()
  await home.getByRole('link', { name: /Help Desk Lockdown/ }).waitFor()
  await home.getByRole('link', { name: new RegExp(title) }).click()
  await home.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor()
  assert.equal(await home.getByRole('link', { name: 'Open teacher console' }).getAttribute('href'), '#/teacher?game=' + game)
  await home.close()
  const teacher = await open('/#/teacher/' + invite + '?game=' + game)
  await teacher.getByLabel('Four-digit teacher PIN').fill('2468')
  await button(teacher, 'Unlock').click()
  assert.equal(await teacher.getByRole('combobox', { name: 'Game', exact: true }).inputValue(), game)
  await teacher.getByLabel('Match format').selectOption('duel')
  await button(teacher, 'Create room').click()
  const boardLink = await teacher.getByLabel('Shared board link', { exact: true }).inputValue()
  assert.equal(boardLink, base + '/#/room/' + roomId)
  const boardA = await open('/#/room/' + roomId)
  const boardB = await open('/#/room/' + roomId)
  await boardA.getByText('TEST-1', { exact: true }).waitFor()
  await boardB.getByText('TEST-2', { exact: true }).waitFor()
  assert.equal(await button(boardA, 'Room chat').count(), 0)
  for (const [index, name] of ['Team A', 'Team B'].entries()) {
    const assignment = teacher.locator('.teacher-layout .team-card').filter({ has: teacher.getByRole('heading', { name, exact: true }) })
    await assignment.getByLabel('Board code for All activities').selectOption(boards[index].id)
    await button(assignment, 'Assign').click()
  }
  const roster = teacher.locator('article.team-card').filter({ has: teacher.getByRole('heading', { name: 'Team A', exact: true }) })
  await button(roster, 'Edit team and members').click()
  await roster.getByRole('textbox', { name: 'Team name' }).fill('Audit Crew')
  await button(roster, 'Add member').click()
  await roster.getByRole('textbox', { name: 'Member 1', exact: true }).fill('Alex')
  await roster.getByLabel('Role for member 1').selectOption('Document Matcher')
  await button(roster, 'Save team').click()
  await teacher.locator('article.team-card').getByRole('heading', { name: 'Audit Crew', exact: true }).waitFor()

  const chatBox = await teacher.locator('.room-chat-dock').boundingBox()
  const mainBox = await teacher.locator('main').boundingBox()
  assert.ok(chatBox.x >= mainBox.x + mainBox.width)
  await openChat(teacher)
  await button(teacher, 'Change display name').click()
  await teacher.getByLabel('Teacher display name').fill('Ms Patel')
  await button(teacher, 'Save name').click()
  await send(teacher, 'Welcome to the audit')
  await openChat(boardA)
  await openChat(boardB)
  for (const board of [boardA, boardB]) await board.getByRole('log').getByText('Welcome to the audit', { exact: true }).waitFor()
  await send(boardA, 'First team says hello')
  await send(boardB, 'Second team is ready')
  for (const page of [teacher, boardA, boardB]) {
    await page.getByRole('log').getByText('First team says hello', { exact: true }).waitFor()
    await page.getByRole('log').getByText('Second team is ready', { exact: true }).waitFor()
    await page.getByRole('log').getByText('Audit Crew', { exact: true }).waitFor()
    await page.getByRole('log').getByText('Ms Patel', { exact: true }).waitFor()
    await button(page, 'Close').click()
    assert.equal(await chatHeading(page).isVisible(), false)
  }

  await button(boardA, 'Play music').click()
  await button(boardA, 'Mute music').waitFor()
  assert.equal(await boardA.evaluate(() => window.testTrackHasSound && window.testAudioContext.state === 'running'), true)
  assert.equal(await button(boardB, 'Play music').count(), 1)
  await button(boardA, 'Mute music').click()
  await button(boardA, 'Play music').waitFor()
  await boardA.waitForFunction(() => window.testAudioContext.state === 'closed')
  await button(boardA, 'Play music').click()
  await button(boardA, 'Mute music').waitFor()
  assert.equal(await boardA.evaluate(() => window.testTrackRenders), 1)
  await button(boardA, 'Mute music').click()

  await button(boardA, 'Play announcements').click()
  await button(boardA, 'Mute announcements').waitFor()
  await button(teacher, 'Start round').click()
  await boardA.getByRole('heading', { name: 'Your mission', exact: true }).waitFor()
  await boardA.waitForFunction(() => window.testAnnouncements.includes('Round 1 begins.'))
  await boardA.waitForFunction(() => window.testAnnouncements.includes('5 minutes remaining.'))
  await button(boardA, 'Continue to activity').click()
  await boardA.getByRole('combobox', { name: 'Who’s taking this turn?' }).selectOption({ label: it ? 'Alex · Ticket Matcher' : 'Alex · Document Matcher' })
  await boardA.getByRole('button', { name: (it ? 'Select check' : 'Select document') + ' TEST-01' }).click()
  await boardA.getByRole('button', { name: (it ? 'Pair to this ticket' : 'Pair to this line') + ' TEST-01' }).click()
  await button(boardA, 'Verify matches').click()
  await boardA.getByText('Checkpoint passed', { exact: true }).waitFor()
  await boardA.waitForFunction(() => window.testAnnouncements.includes('Audit Crew is in the lead.'))
  await button(teacher, 'Pause').click()
  await boardA.getByText('The teacher paused the round. You can still inspect the records.', { exact: true }).waitFor()
  await button(teacher, 'Resume').click()
  await boardA.getByText('The teacher paused the round. You can still inspect the records.', { exact: true }).waitFor({ state: 'hidden' })
  if (it) {
    await button(boardA, 'Recovery').click()
    await button(boardA, 'Verify categories').click()
    for (const step of ['Check the cable', 'Reconnect the cable', 'Retest']) await button(boardA, step).click()
    await button(boardA, 'Verify recovery plan').click()
    await button(boardB, 'Play announcements').click()
    await button(boardB, 'Mute announcements').waitFor()
    const attachments = boardA.getByRole('button', { name: 'Attach to verdict', exact: true })
    await attachments.first().click()
    await attachments.first().click()
    await boardA.getByRole('radio', { name: 'Local network connection' }).check()
    await button(boardA, 'Submit diagnosis').click()
    await boardA.locator('.confetti').waitFor()
    await boardA.waitForFunction(() => window.testAnnouncements.includes('You win!'))
    await boardB.waitForFunction(() => window.testAnnouncements.some(text => text.includes('Your team lost')))
  }
  teacher.on('dialog', dialog => dialog.accept())
  await button(teacher, 'Prepare next round').click()
  await boardA.getByRole('heading', { name: 'Audit Crew', exact: true }).waitFor()
  await openChat(boardA)
  await boardA.getByRole('log').getByText('Welcome to the audit', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Chrome passed ' + game + ' navigation, teacher login, board assignment, roster, pinned chat, teacher rename, music, spoken cues, checkpoints and replay.')
} finally {
  await browser?.close()
  server.close()
}
