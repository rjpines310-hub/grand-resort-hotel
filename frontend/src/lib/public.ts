import { useQuery } from '@tanstack/react-query';
import { publicApi } from '@/services/api';

const img = (id: string, w = 1800) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export const media = {
  hero: img('photo-1540541338287-41700207dee6', 2400),
  beach: img('photo-1507525428034-b723cf961d3e'),
  pool: img('photo-1520250497591-112f2f40a3f4'),
  poolNight: img('photo-1571896349842-33c89424de2d'),
  poolDeck: img('photo-1584132967334-10e028bd69f7'),
  palms: img('photo-1600011689032-8b628b8a8747'),
  dusk: img('photo-1551882547-ff40c63fe5fa'),
  courtyard: img('photo-1535827841776-24afc1e255ac'),
  spa: img('photo-1544161515-4ab6ce6db874'),
  dining: img('photo-1414235077428-338989a2e8c0'),
  villas: img('photo-1573843981267-be1999ff37cd'),
};

export type RoomType = {
  id: string; name: string; code: string; description?: string; capacityAdults: number; capacityChildren: number;
  maxOccupancy: number; bedConfiguration?: string; sizeSqm?: number; baseRate: string | number; weekendRate?: string | number | null;
  amenities: string[]; images: string[]; roomCount?: number;
};

export type Quote = {
  nights: number; averageNightlyRate: number; subtotal: number; discount?: number; taxes: number; fees: number; total: number;
  nightly?: { date: string; rate: number }[];
};

export const useProperty = () =>
  useQuery({ queryKey: ['public', 'property'], queryFn: () => publicApi.property().then(r => r.data), staleTime: 300_000 });

export const useRoomTypes = () =>
  useQuery({ queryKey: ['public', 'room-types'], queryFn: () => publicApi.roomTypes().then(r => r.data.roomTypes as RoomType[]), staleTime: 300_000 });
