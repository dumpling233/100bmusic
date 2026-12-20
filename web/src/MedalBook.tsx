import { useState } from 'react'
import {
  Album,
  AudioLines,
  Check,
  ChevronRight,
  Crown,
  Disc3,
  Earth,
  Heart,
  History,
  Layers,
  Library,
  Medal,
  Music,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { Achievement } from './achievements'
import { Modal } from './Modal'
import { stopMelody } from './melody'
import './achievements.css'

const icons: Record<Achievement['id'], LucideIcon> = {
  firstSong: Disc3,
  firstMelody: Music,
  versions: Layers,
  genres: SlidersHorizontal,
  regions: Earth,
  decades: History,
  favorites: Heart,
  album: Album,
  artists: Users,
  melodies: AudioLines,
  hundred: Library,
  thousand: Crown,
}

const filters = ['全部', '进行中', '已点亮'] as const

function MedalList({ achievements }: { achievements: Achievement[] }) {
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部')
  const litCount = achievements.filter((a) => a.complete).length
  const counts: Record<(typeof filters)[number], number> = {
    全部: achievements.length,
    进行中: achievements.length - litCount,
    已点亮: litCount,
  }
  const items = achievements.filter((a) => filter === '全部' || a.complete === (filter === '已点亮'))
  return (
    <>
      <div className="medal-filters" role="group" aria-label="筛选收藏成就">
        {filters.map((label) => (
          <button key={label} aria-pressed={label === filter} onClick={() => setFilter(label)}>
            {label} <b>{counts[label]}</b>
          </button>
        ))}
      </div>
      {items.length ? (
        <ul key={filter} className="medal-list" aria-label="收藏勋章" tabIndex={0}>
          {items.map(({ id, title, current, goal, description, complete }) => {
            const Icon = icons[id]
            return (
              <li key={id} data-lit={complete}>
                <span className="medal-coin" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <div>
                  <div className="medal-title">
                    <h3>{title}</h3>
                    {complete ? (
                      <span>
                        <Check size={14} />
                        已点亮
                      </span>
                    ) : (
                      <span>
                        {current} / {goal}
                      </span>
                    )}
                  </div>
                  <p>{description}</p>
                  <progress value={current} max={goal} aria-label={title} />
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="medal-empty" role="status">
          {filter === '进行中' ? '全部勋章都已点亮。' : '收藏第一首歌或一张原创旋律，即可点亮第一枚勋章。'}
        </p>
      )}
    </>
  )
}

export function MedalBook({ achievements }: { achievements: Achievement[] }) {
  const [open, setOpen] = useState(false)
  const count = achievements.filter((a) => a.complete).length
  return (
    <>
      <button
        className="medal-entry"
        aria-haspopup="dialog"
        aria-label={`查看收藏成就，已点亮 ${count} / ${achievements.length} 枚勋章`}
        onClick={() => {
          stopMelody()
          setOpen(true)
        }}
      >
        <Medal size={22} />
        <strong>收藏成就</strong>
        <span>
          {count} / {achievements.length}
        </span>
        <span className="medal-preview" aria-hidden="true">
          {achievements.map(({ id, complete, title }) => {
            const Icon = icons[id]
            return (
              <span key={id} data-lit={complete} title={title}>
                <Icon size={16} />
              </span>
            )
          })}
        </span>
        <span className="medal-link">
          勋章册
          <ChevronRight size={16} />
        </span>
      </button>
      {open && (
        <Modal title="收藏成就" close={() => setOpen(false)}>
          <div className="medal-book">
            <h2>
              <Medal size={24} />
              收藏成就
              <span>
                {count} / {achievements.length}
              </span>
            </h2>
            <p>勋章随当前曲库、收藏和喜欢实时更新，不增加经验。</p>
            <progress
              className="medal-total-progress"
              aria-label="勋章总进度"
              value={count}
              max={achievements.length}
            />
            <MedalList achievements={achievements} />
          </div>
        </Modal>
      )}
    </>
  )
}
