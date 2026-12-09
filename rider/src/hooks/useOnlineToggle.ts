import { useState } from 'react';
import { riderService } from '../services/riderService';
import { useRiderContext } from '../context/RiderContext';

// Store online status
const storeOnlineStatus = (isOnline: boolean) => {
  localStorage.setItem('rider_online', String(isOnline));
};

export const useOnlineToggle = () => {
  const { isOnline, setIsOnline, setActiveDelivery, setAvailableOrders, setBannerMessage } = useRiderContext();
  const [toggleLoading, setToggleLoading] = useState(false);

  const toggleOnline = async () => {
    setToggleLoading(true);
    setBannerMessage(null);

    try {
      const nextState = !isOnline;
      if (!nextState) {
        const activeDelivery = await riderService.currentDelivery();
        setActiveDelivery(activeDelivery);
        if (activeDelivery) {
          setBannerMessage({
            type: 'warning',
            message: 'Cannot go offline while you have an active delivery!',
          });
          return;
        }
      }

      await riderService.setAvailability(nextState);
      setIsOnline(nextState);
      storeOnlineStatus(nextState);

      if (!nextState) {
        setAvailableOrders([]);
      }
    } catch (err: any) {
      setBannerMessage({ type: 'error', message: err.message || 'Failed to update online status' });
    } finally {
      setToggleLoading(false);
    }
  };

  return { toggleLoading, toggleOnline };
};
