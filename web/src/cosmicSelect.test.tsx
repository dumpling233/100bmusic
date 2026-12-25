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

  it('专辑目录本地匹配标题和歌手，支持清空、输入法确认与方向键选曲', () => {
    const onChange = vi.fn()
    const options = [
      { value: 'a', label: '秋日', meta: 'Alicia · 3/8' },
      { value: 'b', label: '星夜', meta: 'Leo · 1/8' },
      { value: 'c', label: '星海', meta: 'Leo · 6/9' },
    ]
    act(() =>
      root.render(
        <CosmicSelect variant="directory" ariaLabel="专辑目录" value="a" options={options} onChange={onChange} />,
      ),
    )
    const trigger = host.querySelector<HTMLButtonElement>('button[role="combobox"]')!
    const input = () => document.querySelector<HTMLInputElement>('.album-search input')!
    const write = (text: string) => act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), text)
      input().dispatchEvent(new Event('input', { bubbles: true }))
    })
    const key = (key: string, isComposing = false) => act(() => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key, isComposing, bubbles: true }))
    })
    act(() => trigger.click())
    expect(document.activeElement).toBe(input())
    write('不存在')
    key('Enter')
    expect(document.querySelector('.album-menu [role=status]')?.textContent).toContain('没有匹配')
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="清空专辑搜索"]')!.click())
    expect(document.querySelectorAll('[role=option]')).toHaveLength(3)
    expect(document.activeElement).toBe(input())
    write('星 ＬＥＯ')
    expect(document.querySelectorAll('[role=option]')).toHaveLength(2)
    key('Escape', true)
    key('Enter', true)
    key(' ')
    expect(onChange).not.toHaveBeenCalled()
    key('ArrowDown')
    key('Enter')
    expect(onChange).toHaveBeenCalledExactlyOnceWith('c')
    expect(document.activeElement).toBe(trigger)
    act(() => trigger.click())
    expect(input().value).toBe('')
    key('Escape')
    expect(document.activeElement).toBe(trigger)
    expect(document.querySelector('.album-menu')).toBeNull()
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
