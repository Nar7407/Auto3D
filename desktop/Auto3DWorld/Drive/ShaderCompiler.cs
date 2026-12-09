using System.Runtime.InteropServices;
using System.Text;

namespace Auto3DWorld.Drive;

/// <summary>
/// Compiles HLSL shaders using the built-in Windows d3dcompiler_47.dll so no
/// external DXC native DLLs are required in the MSI payload.
/// </summary>
internal static class ShaderCompiler
{
    private const uint D3DCompileOptimizationLevel3 = 1u << 15;

    [DllImport("d3dcompiler_47.dll", CallingConvention = CallingConvention.StdCall)]
    private static extern int D3DCompile(
        [In] byte[] pSrcData,
        nuint srcDataSize,
        [MarshalAs(UnmanagedType.LPStr)] string pSourceName,
        nint pDefines,
        nint pInclude,
        [MarshalAs(UnmanagedType.LPStr)] string pEntrypoint,
        [MarshalAs(UnmanagedType.LPStr)] string pTarget,
        uint flags1,
        uint flags2,
        out nint ppCode,
        out nint ppErrorMsgs);

    [ComImport]
    [Guid("8BA5FB08-5195-40e2-AC58-0D989C3A0102")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ID3DBlob
    {
        [PreserveSig]
        nint GetBufferPointer();

        [PreserveSig]
        nuint GetBufferSize();
    }

    public static byte[] Compile(string source, string entryPoint, string target, string debugName = "DriveShader.hlsl")
    {
        var bytes = Encoding.UTF8.GetBytes(source);
        var hr = D3DCompile(
            bytes,
            (nuint)bytes.Length,
            debugName,
            nint.Zero,
            nint.Zero,
            entryPoint,
            target,
            D3DCompileOptimizationLevel3,
            0,
            out nint codePtr,
            out nint errPtr);

        try
        {
            if (hr < 0 || codePtr == nint.Zero)
            {
                var errMsg = ReadBlobString(errPtr);
                throw new InvalidOperationException(
                    $"HLSL compile failed ({entryPoint} / {target}, 0x{hr:X8}): {errMsg}");
            }

            var blob = (ID3DBlob)Marshal.GetObjectForIUnknown(codePtr);
            var size = checked((int)blob.GetBufferSize());
            var bytecode = new byte[size];
            Marshal.Copy(blob.GetBufferPointer(), bytecode, 0, size);
            return bytecode;
        }
        finally
        {
            if (codePtr != nint.Zero) Marshal.Release(codePtr);
            if (errPtr != nint.Zero) Marshal.Release(errPtr);
        }
    }

    private static string ReadBlobString(nint ptr)
    {
        if (ptr == nint.Zero) return "Unknown shader error";
        var blob = (ID3DBlob)Marshal.GetObjectForIUnknown(ptr);
        var size = checked((int)blob.GetBufferSize());
        if (size <= 0) return "Empty error blob";
        var data = new byte[size];
        Marshal.Copy(blob.GetBufferPointer(), data, 0, size);
        return Encoding.UTF8.GetString(data).TrimEnd('\0', '\r', '\n');
    }
}
