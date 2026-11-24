// The signed-in user's portfolio_positions. add / update validate with validatePosition before any request.
import { validatePosition } from '../../../lib/portfolio';
import type { Position, PositionInput } from '../../../lib/portfolio';
import { useOwnedRows } from './useOwnedRows';

export const usePositions = () => useOwnedRows<Position, PositionInput>('portfolio_positions', validatePosition);
