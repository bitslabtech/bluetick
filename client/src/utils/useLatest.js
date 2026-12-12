import { useState } from 'react';
import { createLatest } from './latestRequest';

/** One stable latest-request guard per component. */
export const useLatest = () => useState(createLatest)[0];
