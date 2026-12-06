using System.Runtime.InteropServices;

namespace Auto3DWorld;

public sealed class XInputService : IDisposable
{
    private const uint ErrorSuccess = 0;
    private const uint ErrorDeviceNotConnected = 1167;
    private const ushort DpadUp = 0x0001;
    private const ushort DpadDown = 0x0002;
    private const ushort LeftShoulder = 0x0100;
    private const ushort RightShoulder = 0x0200;
    private const ushort ButtonB = 0x2000;

    private readonly Timer _timer;
    private volatile bool _connected;
    private volatile bool _disposed;
    private double _rumbleLeft;
    private double _rumbleRight;
    private long _rumbleAt;
    private bool _lastGearUp;
    private bool _lastGearDown;
    private bool _lastHandbrake;

    public event Action<DriveInput>? Input;

    public XInputService()
    {
        _timer = new Timer(Poll, null, Timeout.Infinite, Timeout.Infinite);
    }

    public void Start()
    {
        _timer.Change(0, 8);
    }

    public void SetRumble(double left, double right)
    {
        _rumbleLeft = Math.Clamp(left, 0, 1);
        _rumbleRight = Math.Clamp(right, 0, 1);
        _rumbleAt = Environment.TickCount64;
    }

    private void Poll(object? state)
    {
        if (_disposed)
        {
            return;
        }

        try
        {
            var result = XInputGetState(0, out var pad);
            if (result == ErrorDeviceNotConnected)
            {
                if (_connected)
                {
                    _connected = false;
                    _lastGearUp = _lastGearDown = _lastHandbrake = false;
                    Input?.Invoke(Neutral());
                }

                return;
            }

            if (result != ErrorSuccess)
            {
                return;
            }

            _connected = true;
            var g = pad.Gamepad;
            var gearUp = (g.wButtons & (RightShoulder | DpadUp)) != 0;
            var gearDown = (g.wButtons & (LeftShoulder | DpadDown)) != 0;
            var handbrake = (g.wButtons & ButtonB) != 0;

            Input?.Invoke(new DriveInput
            {
                Throttle = g.bRightTrigger / 255.0,
                Brake = g.bLeftTrigger / 255.0,
                Steer = Curve(g.sThumbLX),
                Handbrake = handbrake,
                GearUp = gearUp,
                GearDown = gearDown,
            });

            _lastGearUp = gearUp;
            _lastGearDown = gearDown;
            _lastHandbrake = handbrake;

            var now = Environment.TickCount64;
            if (now - _rumbleAt > 250)
            {
                _rumbleLeft = 0;
                _rumbleRight = 0;
            }

            var vibration = new XInputVibration
            {
                LeftMotorSpeed = (ushort)(_rumbleLeft * 65535),
                RightMotorSpeed = (ushort)(_rumbleRight * 65535),
            };
            XInputSetState(0, ref vibration);
        }
        catch (DllNotFoundException)
        {
            _disposed = true;
        }
        catch
        {
            // A dropped controller must never take the app down.
        }
    }

    private static DriveInput Neutral() => new()
    {
        Throttle = 0,
        Brake = 0,
        Steer = 0,
        Handbrake = false,
        GearUp = false,
        GearDown = false,
    };

    private static double Curve(short raw)
    {
        const double deadzone = 0.12;
        var value = Math.Clamp(raw / 32767.0, -1.0, 1.0);
        var magnitude = Math.Abs(value);
        if (magnitude < deadzone)
        {
            return 0;
        }

        var normalized = (magnitude - deadzone) / (1 - deadzone);
        return Math.Sign(value) * Math.Pow(normalized, 1.35);
    }

    public void Dispose()
    {
        _disposed = true;
        _timer.Dispose();
        try
        {
            var vibration = new XInputVibration();
            XInputSetState(0, ref vibration);
        }
        catch
        {
            // Ignore if the library is unavailable.
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct XInputGamepad
    {
        public ushort wButtons;
        public byte bLeftTrigger;
        public byte bRightTrigger;
        public short sThumbLX;
        public short sThumbLY;
        public short sThumbRX;
        public short sThumbRY;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct XInputState
    {
        public uint dwPacketNumber;
        public XInputGamepad Gamepad;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct XInputVibration
    {
        public ushort LeftMotorSpeed;
        public ushort RightMotorSpeed;
    }

    [DllImport("xinput1_4.dll")]
    private static extern uint XInputGetState(uint dwUserIndex, out XInputState pState);

    [DllImport("xinput1_4.dll")]
    private static extern uint XInputSetState(uint dwUserIndex, ref XInputVibration pVibration);
}
