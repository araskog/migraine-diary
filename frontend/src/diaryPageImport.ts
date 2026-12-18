import { lazy } from 'react'

export const importDiaryPage = () => import('./DiaryPage')

export const DiaryPage = lazy(importDiaryPage)
