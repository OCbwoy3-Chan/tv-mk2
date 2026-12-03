import {createContext, useContext} from 'react'
import {useIsFocused} from '@react-navigation/native'

export const TilePageFocusContext = createContext(true)

export function useTilePageFocused() {
  const screenFocused = useIsFocused()
  const pageFocused = useContext(TilePageFocusContext)
  return screenFocused && pageFocused
}
