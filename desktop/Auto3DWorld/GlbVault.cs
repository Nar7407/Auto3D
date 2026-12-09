using System.IO;
using System.Text;
using Microsoft.Data.Sqlite;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace Auto3DWorld;

public sealed record VaultModel(
    string Id,
    string VehicleId,
    string VariantId,
    string Label,
    string FileName,
    string RelPath,
    long SizeBytes,
    string Source,
    string CreatedAt,
    string Kind = "vehicle")
{
    public string Url =>
        $"https://vault.auto3d.local/{string.Join("/", RelPath.Split('/').Select(Uri.EscapeDataString))}";
}

public sealed class GlbVault
{
    private sealed class UploadState
    {
        public required string VehicleId { get; init; }
        public required string FileName { get; init; }
        public required string? Label { get; init; }
        public required string Source { get; init; }
        public required string Kind { get; init; }
        public required string PartPath { get; init; }
        public long Bytes { get; set; }
    }

    private readonly string _modelsRoot;
    private readonly string _dbPath;
    private readonly string _uploadsRoot;
    private readonly Func<IntPtr> _windowHandle;
    private readonly Dictionary<string, UploadState> _uploads = new(StringComparer.Ordinal);
    private readonly object _gate = new();

    public GlbVault(string modelsRoot, Func<IntPtr> windowHandle)
    {
        _modelsRoot = Path.GetFullPath(modelsRoot);
        _dbPath = Path.Combine(Path.GetDirectoryName(_modelsRoot)!, "vault.db");
        _uploadsRoot = Path.Combine(Path.GetDirectoryName(_modelsRoot)!, "uploads");
        _windowHandle = windowHandle;
    }

    public void Initialize()
    {
        Directory.CreateDirectory(_modelsRoot);
        Directory.CreateDirectory(_uploadsRoot);

        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS models (
              id          TEXT PRIMARY KEY,
              vehicle_id  TEXT NOT NULL,
              variant_id  TEXT NOT NULL,
              label       TEXT NOT NULL,
              file_name   TEXT NOT NULL,
              rel_path    TEXT NOT NULL UNIQUE,
              size_bytes  INTEGER NOT NULL,
              source      TEXT NOT NULL DEFAULT 'upload',
              created_at  TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_models_vehicle ON models(vehicle_id);
            CREATE TABLE IF NOT EXISTS settings (
              key    TEXT PRIMARY KEY,
              value  TEXT NOT NULL
            );
            """;
        cmd.ExecuteNonQuery();

        // Additive migration for vaults created before the Vehicle|Gun discriminator.
        using var hasKind = conn.CreateCommand();
        hasKind.CommandText = "SELECT COUNT(1) FROM pragma_table_info('models') WHERE name = 'kind'";
        if (Convert.ToInt64(hasKind.ExecuteScalar()) == 0)
        {
            using var alter = conn.CreateCommand();
            alter.CommandText = "ALTER TABLE models ADD COLUMN kind TEXT NOT NULL DEFAULT 'vehicle'";
            alter.ExecuteNonQuery();
        }
    }

    public Task<string?> GetSettingAsync(string key)
    {
        return Task.Run(() =>
        {
            using var conn = Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT value FROM settings WHERE key = $key";
            cmd.Parameters.AddWithValue("$key", key);
            return cmd.ExecuteScalar() as string;
        });
    }

    public Task SetSettingAsync(string key, string value)
    {
        return Task.Run(() =>
        {
            using var conn = Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO settings (key, value) VALUES ($key, $value)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """;
            cmd.Parameters.AddWithValue("$key", key);
            cmd.Parameters.AddWithValue("$value", value);
            cmd.ExecuteNonQuery();
        });
    }

    public Task<List<VaultModel>> ImportFilesAsync(string vehicleId)
    {
        return ImportPickerAsync(vehicleId, folder: false);
    }

    public Task<List<VaultModel>> ImportFolderAsync(string vehicleId)
    {
        return ImportPickerAsync(vehicleId, folder: true);
    }

    private async Task<List<VaultModel>> ImportPickerAsync(string vehicleId, bool folder)
    {
        var results = new List<VaultModel>();
        var hwnd = _windowHandle();

        if (folder)
        {
            var picker = new FolderPicker
            {
                SuggestedStartLocation = PickerLocationId.ComputerFolder,
                ViewMode = PickerViewMode.List,
            };
            picker.FileTypeFilter.Add("*");
            InitializeWithWindow.Initialize(picker, hwnd);

            var selected = await picker.PickSingleFolderAsync();
            if (selected is null || string.IsNullOrWhiteSpace(selected.Path))
            {
                return results;
            }

            string[] files;
            try
            {
                files = Directory.EnumerateFiles(selected.Path, "*.*", SearchOption.AllDirectories)
                    .Where(IsModelFile)
                    .ToArray();
            }
            catch
            {
                return results;
            }

            foreach (var path in files)
            {
                try
                {
                    results.Add(await ImportPathAsync(path, vehicleId, "upload"));
                }
                catch
                {
                    // Keep importing the rest of the folder.
                }
            }

            return results;
        }

        var filePicker = new FileOpenPicker
        {
            SuggestedStartLocation = PickerLocationId.Downloads,
            ViewMode = PickerViewMode.List,
        };
        filePicker.FileTypeFilter.Add(".glb");
        filePicker.FileTypeFilter.Add(".gltf");
        InitializeWithWindow.Initialize(filePicker, hwnd);

        var picked = await filePicker.PickMultipleFilesAsync();
        if (picked is null)
        {
            return results;
        }

        foreach (var file in picked)
        {
            if (string.IsNullOrWhiteSpace(file.Path))
            {
                continue;
            }

            try
            {
                results.Add(await ImportPathAsync(file.Path, vehicleId, "upload"));
            }
            catch
            {
                // Keep importing the rest of the selection.
            }
        }

        return results;
    }

    public Task<VaultModel> ImportPathAsync(string sourcePath, string vehicleId, string source, string? label = null, string kind = "vehicle")
    {
        return Task.Run(() => ImportPath(sourcePath, vehicleId, source, label, kind));
    }

    private VaultModel ImportPath(string sourcePath, string vehicleId, string source, string? label, string kind = "vehicle")
    {
        var fileName = Path.GetFileName(sourcePath);
        if (!IsModelFile(fileName))
        {
            throw new InvalidOperationException("Only .glb and .gltf files are supported.");
        }

        var vehicle = SanitizeSegment(vehicleId, "unmatched");
        var variantId = NewVariantId();
        var folder = Path.Combine(_modelsRoot, vehicle);
        Directory.CreateDirectory(folder);

        var destination = UniquePath(folder, variantId, Path.GetExtension(fileName));
        File.Copy(sourcePath, destination, overwrite: false);

        var relPath = $"{vehicle}/{Path.GetFileName(destination)}";
        var info = new FileInfo(destination);
        var normalizedKind = kind == "gun" ? "gun" : "vehicle";
        return Insert(vehicle, variantId, label ?? LabelFromFileName(fileName), fileName, relPath, info.Length, source, normalizedKind);
    }

    public string BeginWrite(string vehicleId, string fileName, string? label, string source, string kind = "vehicle")
    {
        if (!IsModelFile(fileName))
        {
            throw new InvalidOperationException("Only .glb and .gltf files are supported.");
        }

        var uploadId = Guid.NewGuid().ToString("N");
        var partPath = Path.Combine(_uploadsRoot, uploadId + ".part");
        Directory.CreateDirectory(_uploadsRoot);
        File.WriteAllBytes(partPath, Array.Empty<byte>());

        lock (_gate)
        {
            _uploads[uploadId] = new UploadState
            {
                VehicleId = SanitizeSegment(vehicleId, "unmatched"),
                FileName = Path.GetFileName(fileName),
                Label = label,
                Source = string.IsNullOrWhiteSpace(source) ? "upload" : source,
                Kind = kind == "gun" ? "gun" : "vehicle",
                PartPath = partPath,
            };
        }

        return uploadId;
    }

    public long AppendChunk(string uploadId, string base64)
    {
        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(base64);
        }
        catch (FormatException)
        {
            throw new InvalidOperationException("Invalid upload chunk.");
        }

        if (bytes.Length > 8 * 1024 * 1024)
        {
            throw new InvalidOperationException("Upload chunk exceeds 8 MB.");
        }

        lock (_gate)
        {
            if (!_uploads.TryGetValue(uploadId, out var upload))
            {
                throw new InvalidOperationException("Unknown upload.");
            }

            upload.Bytes += bytes.Length;
            if (upload.Bytes > 4L * 1024 * 1024 * 1024)
            {
                throw new InvalidOperationException("Model exceeds the 4 GB vault limit.");
            }

            using var stream = new FileStream(upload.PartPath, FileMode.Append, FileAccess.Write, FileShare.None);
            stream.Write(bytes, 0, bytes.Length);
            return upload.Bytes;
        }
    }

    public VaultModel FinishWrite(string uploadId)
    {
        UploadState upload;
        lock (_gate)
        {
            if (!_uploads.Remove(uploadId, out upload!))
            {
                throw new InvalidOperationException("Unknown upload.");
            }
        }

        var variantId = NewVariantId();
        var folder = Path.Combine(_modelsRoot, upload.VehicleId);
        Directory.CreateDirectory(folder);
        var destination = UniquePath(folder, variantId, Path.GetExtension(upload.FileName));
        File.Move(upload.PartPath, destination, overwrite: false);

        var relPath = $"{upload.VehicleId}/{Path.GetFileName(destination)}";
        var info = new FileInfo(destination);
        return Insert(
            upload.VehicleId,
            variantId,
            upload.Label ?? LabelFromFileName(upload.FileName),
            upload.FileName,
            relPath,
            info.Length,
            upload.Source,
            upload.Kind);
    }

    public void AbortWrite(string uploadId)
    {
        lock (_gate)
        {
            if (_uploads.Remove(uploadId, out var upload))
            {
                TryDelete(upload.PartPath);
            }
        }
    }

    public Task<List<VaultModel>> ListAsync()
    {
        return Task.Run(() =>
        {
            using var conn = Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT id, vehicle_id, variant_id, label, file_name, rel_path, size_bytes, source, created_at, kind FROM models ORDER BY created_at ASC, rowid ASC";
            using var reader = cmd.ExecuteReader();
            var list = new List<VaultModel>();
            while (reader.Read())
            {
                list.Add(ReadModel(reader));
            }

            return list;
        });
    }

    /// <summary>
    /// Full path to the .glb the native drive renderer should load. Tries the
    /// web variant id first, then falls back to the newest model for the vehicle.
    /// </summary>
    public string? ResolveDrivePath(string vehicleId, string variantId)
    {
        var vehicle = SanitizeSegment(vehicleId, "unmatched");
        using var conn = Open();
        string? rel = null;

        if (!string.IsNullOrWhiteSpace(variantId))
        {
            using var byVariant = conn.CreateCommand();
            byVariant.CommandText = "SELECT rel_path FROM models WHERE vehicle_id = $vehicle AND variant_id = $variant LIMIT 1";
            byVariant.Parameters.AddWithValue("$vehicle", vehicle);
            byVariant.Parameters.AddWithValue("$variant", variantId);
            rel = byVariant.ExecuteScalar() as string;
        }

        if (rel is null)
        {
            using var latest = conn.CreateCommand();
            latest.CommandText = "SELECT rel_path FROM models WHERE vehicle_id = $vehicle ORDER BY created_at DESC, rowid DESC LIMIT 1";
            latest.Parameters.AddWithValue("$vehicle", vehicle);
            rel = latest.ExecuteScalar() as string;
        }

        if (string.IsNullOrEmpty(rel))
        {
            return null;
        }

        var fullPath = Path.Combine(_modelsRoot, rel.Replace('/', Path.DirectorySeparatorChar));
        return File.Exists(fullPath) ? fullPath : null;
    }

    public Task<VaultModel?> AssignVehicleAsync(string id, string vehicleId)
    {
        var vehicle = SanitizeSegment(vehicleId, "unmatched");
        return Task.Run(() =>
        {
            using var conn = Open();
            using var get = conn.CreateCommand();
            get.CommandText = "SELECT variant_id, label, file_name, rel_path, size_bytes, source, created_at, kind FROM models WHERE id = $id";
            get.Parameters.AddWithValue("$id", id);
            using var reader = get.ExecuteReader();
            if (!reader.Read())
            {
                return null;
            }

            var variantId = reader.GetString(0);
            var label = reader.GetString(1);
            var fileName = reader.GetString(2);
            var relPath = reader.GetString(3);
            var sizeBytes = reader.GetInt64(4);
            var source = reader.GetString(5);
            var createdAt = reader.GetString(6);
            var kind = reader.IsDBNull(7) ? "vehicle" : reader.GetString(7);
            reader.Close();

            if (string.Equals(relPath.Split('/')[0], vehicle, StringComparison.Ordinal))
            {
                return new VaultModel(id, vehicle, variantId, label, fileName, relPath, sizeBytes, source, createdAt, kind);
            }

            var newId = $"{vehicle}::{variantId}";
            var existing = conn.CreateCommand();
            existing.CommandText = "SELECT COUNT(1) FROM models WHERE id = $id";
            existing.Parameters.AddWithValue("$id", newId);
            if (Convert.ToInt64(existing.ExecuteScalar()) > 0)
            {
                variantId = NewVariantId();
                newId = $"{vehicle}::{variantId}";
            }

            var sourcePath = Path.Combine(_modelsRoot, relPath.Replace('/', Path.DirectorySeparatorChar));
            var folder = Path.Combine(_modelsRoot, vehicle);
            Directory.CreateDirectory(folder);
            var destination = UniquePath(folder, variantId, Path.GetExtension(fileName));
            File.Move(sourcePath, destination, overwrite: false);
            var newRel = $"{vehicle}/{Path.GetFileName(destination)}";

            using var update = conn.CreateCommand();
            update.CommandText = "UPDATE models SET id = $newId, vehicle_id = $vehicle, rel_path = $rel WHERE id = $oldId";
            update.Parameters.AddWithValue("$newId", newId);
            update.Parameters.AddWithValue("$vehicle", vehicle);
            update.Parameters.AddWithValue("$rel", newRel);
            update.Parameters.AddWithValue("$oldId", id);
            update.ExecuteNonQuery();

            return new VaultModel(newId, vehicle, variantId, label, fileName, newRel, sizeBytes, source, createdAt, kind);
        });
    }

    public Task<VaultModel?> RenameAsync(string id, string label)
    {
        var clean = (label ?? string.Empty).Trim();
        if (clean.Length == 0)
        {
            return Task.FromResult<VaultModel?>(null);
        }

        if (clean.Length > 32)
        {
            clean = clean[..32];
        }

        return Task.Run(() =>
        {
            using var conn = Open();
            using var update = conn.CreateCommand();
            update.CommandText = "UPDATE models SET label = $label WHERE id = $id";
            update.Parameters.AddWithValue("$label", clean);
            update.Parameters.AddWithValue("$id", id);
            if (update.ExecuteNonQuery() == 0)
            {
                return null;
            }

            using var get = conn.CreateCommand();
            get.CommandText = "SELECT id, vehicle_id, variant_id, label, file_name, rel_path, size_bytes, source, created_at FROM models WHERE id = $id";
            get.Parameters.AddWithValue("$id", id);
            using var reader = get.ExecuteReader();
            return reader.Read() ? ReadModel(reader) : null;
        });
    }

    public Task<bool> DeleteAsync(string id)
    {
        return Task.Run(() =>
        {
            using var conn = Open();
            using var get = conn.CreateCommand();
            get.CommandText = "SELECT rel_path FROM models WHERE id = $id";
            get.Parameters.AddWithValue("$id", id);
            var relPath = get.ExecuteScalar() as string;
            if (relPath is null)
            {
                return false;
            }

            using var delete = conn.CreateCommand();
            delete.CommandText = "DELETE FROM models WHERE id = $id";
            delete.Parameters.AddWithValue("$id", id);
            delete.ExecuteNonQuery();

            TryDelete(Path.Combine(_modelsRoot, relPath.Replace('/', Path.DirectorySeparatorChar)));
            return true;
        });
    }

    public Task ClearAsync()
    {
        return Task.Run(() =>
        {
            using var conn = Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "DELETE FROM models";
            cmd.ExecuteNonQuery();

            if (!Directory.Exists(_modelsRoot))
            {
                return;
            }

            foreach (var file in Directory.EnumerateFiles(_modelsRoot, "*.*", SearchOption.AllDirectories))
            {
                if (IsModelFile(file))
                {
                    TryDelete(file);
                }
            }
        });
    }

    public bool TryResolveUrl(string requestUri, out string fullPath)
    {
        fullPath = string.Empty;

        if (!Uri.TryCreate(requestUri, UriKind.Absolute, out var uri))
        {
            return false;
        }

        const string prefix = "/__vault/";
        if (!uri.AbsolutePath.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var encoded = uri.AbsolutePath[prefix.Length..];
        string relative;
        try
        {
            relative = Uri.UnescapeDataString(encoded);
        }
        catch
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(relative) || relative.Contains('\0'))
        {
            return false;
        }

        var root = _modelsRoot.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var candidate = Path.GetFullPath(Path.Combine(_modelsRoot, relative.Replace('/', Path.DirectorySeparatorChar)));
        if (!candidate.StartsWith(root, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        if (!File.Exists(candidate))
        {
            return false;
        }

        fullPath = candidate;
        return true;
    }

    private VaultModel Insert(string vehicleId, string variantId, string label, string fileName, string relPath, long sizeBytes, string source, string kind = "vehicle")
    {
        var id = $"{vehicleId}::{variantId}";
        var createdAt = DateTimeOffset.UtcNow.ToString("O");

        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT INTO models (id, vehicle_id, variant_id, label, file_name, rel_path, size_bytes, source, created_at, kind)
            VALUES ($id, $vehicle, $variant, $label, $file, $rel, $size, $source, $created, $kind)
            """;
        cmd.Parameters.AddWithValue("$id", id);
        cmd.Parameters.AddWithValue("$vehicle", vehicleId);
        cmd.Parameters.AddWithValue("$variant", variantId);
        cmd.Parameters.AddWithValue("$label", label);
        cmd.Parameters.AddWithValue("$file", fileName);
        cmd.Parameters.AddWithValue("$rel", relPath);
        cmd.Parameters.AddWithValue("$size", sizeBytes);
        cmd.Parameters.AddWithValue("$source", source);
        cmd.Parameters.AddWithValue("$created", createdAt);
        cmd.Parameters.AddWithValue("$kind", kind);
        cmd.ExecuteNonQuery();

        return new VaultModel(id, vehicleId, variantId, label, fileName, relPath, sizeBytes, source, createdAt, kind);
    }

    private SqliteConnection Open()
    {
        var conn = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = _dbPath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Cache = SqliteCacheMode.Shared,
        }.ToString());
        conn.Open();
        return conn;
    }

    private static VaultModel ReadModel(SqliteDataReader reader) => new(
        reader.GetString(0),
        reader.GetString(1),
        reader.GetString(2),
        reader.GetString(3),
        reader.GetString(4),
        reader.GetString(5),
        reader.GetInt64(6),
        reader.GetString(7),
        reader.GetString(8),
        reader.IsDBNull(9) ? "vehicle" : reader.GetString(9));

    private static bool IsModelFile(string path)
    {
        var ext = Path.GetExtension(path);
        return ext.Equals(".glb", StringComparison.OrdinalIgnoreCase) ||
               ext.Equals(".gltf", StringComparison.OrdinalIgnoreCase);
    }

    private static string NewVariantId() =>
        $"v-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds():x}-{Random.Shared.Next(0x1000, 0xFFFF):x}";

    private static string SanitizeSegment(string value, string fallback)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return fallback;
        }

        var clean = new StringBuilder(value.Length);
        foreach (var ch in value.Trim())
        {
            if (char.IsLetterOrDigit(ch) || ch is '-' or '_' or '.')
            {
                clean.Append(ch);
            }
            else if (ch is ' ' or '/' or '\\')
            {
                clean.Append('-');
            }
        }

        var result = clean.ToString().Trim('.', '-', '_');
        if (result.Length == 0)
        {
            return fallback;
        }

        return result.Length > 64 ? result[..64] : result;
    }

    private static string LabelFromFileName(string fileName)
    {
        var stem = Path.GetFileNameWithoutExtension(fileName)
            .Replace('_', ' ')
            .Replace('-', ' ')
            .Trim();
        if (stem.Length == 0)
        {
            return "Imported Model";
        }

        return stem.Length > 32 ? stem[..32] : stem;
    }

    private static string UniquePath(string folder, string variantId, string extension)
    {
        var path = Path.Combine(folder, variantId + extension);
        var n = 2;
        while (File.Exists(path))
        {
            path = Path.Combine(folder, $"{variantId}-{n++}{extension}");
        }

        return path;
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch
        {
            // Best-effort cleanup.
        }
    }
}
