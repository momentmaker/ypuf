import { createContext, use } from 'react';

export const OpenBox = createContext<() => void>(() => {});

/** Opens the one box that adds or finds anything. */
export const useOpenBox = (): (() => void) => use(OpenBox);
