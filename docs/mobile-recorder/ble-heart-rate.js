const HR_SERVICE = "heart_rate";
const HR_CHARACTERISTIC = "heart_rate_measurement";

export function parseHeartRate(dataView) {
  const flags = dataView.getUint8(0);
  const is16Bit = (flags & 0x01) !== 0;
  return is16Bit ? dataView.getUint16(1, true) : dataView.getUint8(1);
}

export function createHeartRateClient({ onBpm, onConnectionChange } = {}) {
  const supported = typeof navigator !== "undefined" && Boolean(navigator.bluetooth?.requestDevice);

  let device = null;
  let characteristic = null;
  let connected = false;

  function handleMeasurement(event) {
    const bpm = parseHeartRate(event.target.value);
    onBpm?.(bpm);
  }

  function handleDisconnected() {
    connected = false;
    characteristic = null;
    onConnectionChange?.(false, device?.name ?? null);
  }

  async function connect() {
    if (!supported) {
      throw new Error("Web Bluetooth is not supported on this device/browser.");
    }

    device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [HR_SERVICE] }]
    });
    device.addEventListener("gattserverdisconnected", handleDisconnected);

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(HR_SERVICE);
    characteristic = await service.getCharacteristic(HR_CHARACTERISTIC);
    characteristic.addEventListener("characteristicvaluechanged", handleMeasurement);
    await characteristic.startNotifications();

    connected = true;
    onConnectionChange?.(true, device.name || "HR Monitor");
    return device.name || "HR Monitor";
  }

  async function disconnect() {
    if (characteristic) {
      try {
        characteristic.removeEventListener("characteristicvaluechanged", handleMeasurement);
        await characteristic.stopNotifications();
      } catch {
        // Ignore if already disconnected
      }
      characteristic = null;
    }
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    }
    connected = false;
    onConnectionChange?.(false, null);
  }

  return {
    supported,
    isConnected: () => connected,
    connect,
    disconnect
  };
}
