'use client';

import { useRouter } from 'next/navigation';
import type { Medicamento } from '../types';
import DetailScreen from './DetailScreen';

export default function ProspectoFichaClient({ medicamento }: { medicamento: Medicamento }) {
  const router = useRouter();
  return (
    <DetailScreen
      medicamento={medicamento}
      onBack={() => {
        if (typeof window !== 'undefined' && window.history.length > 1) router.back();
        else router.push('/buscar');
      }}
    />
  );
}
