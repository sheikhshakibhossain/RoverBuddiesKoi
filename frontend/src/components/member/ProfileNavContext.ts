import { createContext } from "react"

export const ProfileNavContext = createContext<(memberId: string) => void>(() => {})
