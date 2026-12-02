import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';

import { useRepository } from '@/data';
import { MyPhotos } from '@/ui/MyPhotos';
import { Screen } from '@/ui/ui';

export default function MyPhotosScreen() {
  const repo = useRepository();
  useFocusEffect(
    useCallback(() => {
      void repo.reload();
    }, [repo]),
  );
  return (
    <Screen eyebrow="You" title="My photos">
      <MyPhotos />
    </Screen>
  );
}
