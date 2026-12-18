import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HandlerStack } from '../src/renderer/src/lib/handlerStack.ts'

type Action = 'search' | 'reload'

describe('HandlerStack', () => {
  it('answers with the newest handler', () => {
    const stack = new HandlerStack<Action, string>()
    stack.register({ search: 'app', reload: 'app' })
    stack.register({ search: 'view' })
    assert.equal(stack.get('search'), 'view')
    assert.equal(stack.get('reload'), 'app')
  })

  it('brings back the handler it replaced', () => {
    const stack = new HandlerStack<Action, string>()
    stack.register({ search: 'app' })
    const unregister = stack.register({ search: 'view' })
    unregister()
    assert.equal(stack.get('search'), 'app')
  })

  it('skips a replaced handler that has already gone', () => {
    const stack = new HandlerStack<Action, string>()
    stack.register({ search: 'app' })
    const unregisterView = stack.register({ search: 'view' })
    const unregisterDialog = stack.register({ search: 'dialog' })
    unregisterView()
    assert.equal(stack.get('search'), 'dialog')
    unregisterDialog()
    assert.equal(stack.get('search'), 'app')
  })

  it('removes only its own registration when a handler is registered twice', () => {
    const stack = new HandlerStack<Action, string>()
    const handlers = { search: 'app' }
    const unregister = stack.register(handlers)
    stack.register(handlers)
    unregister()
    unregister()
    assert.equal(stack.get('search'), 'app')
  })

  it('is empty once everything is unregistered', () => {
    const stack = new HandlerStack<Action, string>()
    const unregister = stack.register({ search: 'app' })
    assert.equal(stack.isEmpty, false)
    unregister()
    assert.equal(stack.isEmpty, true)
    assert.equal(stack.get('search'), undefined)
  })
})
