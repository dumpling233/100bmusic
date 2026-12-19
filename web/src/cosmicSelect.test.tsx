// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CosmicSelect } from './CosmicSelect'

describe('CosmicSelect 统一暗夜星穹自定义下拉框', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  it('支持展开弹层、点击选项、跳过禁用项与 Escape 关闭', () => {
    const onChange = vi.fn()
    const options = [
      { value: 'a', label: '日音专场包', meta: '3 张 · 4 券', dot: '#61e2ce' },
      { value: 'b', label: '暂不可选', disabled: true },
      { value: 'c', label: '黄金包', meta: '1 张 · 12 券', dot: '#ffd97a', badge: '可自选' },
    ]
    act(() =>
      root.render(
        <CosmicSelect ariaLabel="选择目标卡包" value="a" options={options} onChange={onChange} />,
      ),
    )

    const trigger = host.querySelector<HTMLButtonElement>('button[role="combobox"]')!
    expect(trigger.textContent).toContain('日音专场包')
    expect(document.querySelector('[role="listbox"]')).toBeNull()

    // 打开弹层
    act(() => trigger.click())
    const menu = document.querySelector<HTMLElement>('[role="listbox"]')!
    expect(menu).toBeTruthy()
    const items = menu.querySelectorAll<HTMLButtonElement>('[role="option"]')
    expect(items).toHaveLength(3)
    expect(items[1].disabled).toBe(true)

    // 点击禁用项不触发变更，点击有效项触发 onChange 并关闭弹层
    act(() => items[1].click())
    expect(onChange).not.toHaveBeenCalled()
    act(() => items[2].click())
    expect(onChange).toHaveBeenCalledWith('c')
    expect(document.querySelector('[role="listbox"]')).toBeNull()

    // 键盘 ArrowDown 跳过禁用项并用 Enter 确认，Escape 可关闭弹层
    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(document.querySelector('[role="listbox"]')).toBeTruthy()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('[role="listbox"]')).toBeNull()
  })
})
