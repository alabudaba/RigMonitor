using System.IO.Compression;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Security.Cryptography;
using System.Text.Json;
// Read bundle metadata without loading or executing distributed assemblies.
byte[] bytes = File.ReadAllBytes(args[0]);
byte[] signature = Convert.FromHexString("8b1202b96a612038727b930214d7a03213f5b9e6efae3318ee3b2dce24b36aae");
int marker = bytes.AsSpan().IndexOf(signature);
if (marker < 8) throw new Exception("Not a .NET bundle");
using var input = new MemoryStream(bytes);
using var reader = new BinaryReader(input);
input.Position = BitConverter.ToInt64(bytes, marker - 8);
uint major = reader.ReadUInt32(), minor = reader.ReadUInt32();
int count = reader.ReadInt32();
string id = reader.ReadString();
if (major != 6) throw new Exception("Unsupported bundle format " + major);
input.Position += 40;
var entries = new List<object>();
for (int i = 0; i < count; i++) {
    long offset = reader.ReadInt64(), size = reader.ReadInt64(), compressed = reader.ReadInt64();
    byte type = reader.ReadByte(); string name = reader.ReadString(); long next = input.Position;
    byte[] data = bytes.AsSpan((int)offset, (int)(compressed > 0 ? compressed : size)).ToArray();
    if (compressed > 0) {
        using var deflate = new DeflateStream(new MemoryStream(data), CompressionMode.Decompress);
        using var output = new MemoryStream(); deflate.CopyTo(output); data = output.ToArray();
    }
    var attributes = new Dictionary<string, string>(); var resources = new List<object>();
    if (data.Length > 2 && data[0] == 'M' && data[1] == 'Z') {
        using var pe = new PEReader(new MemoryStream(data));
        if (pe.HasMetadata) {
            var md = pe.GetMetadataReader();
            foreach (var h in md.GetAssemblyDefinition().GetCustomAttributes()) {
                var a = md.GetCustomAttribute(h);
                if (a.Constructor.Kind != HandleKind.MemberReference) continue;
                var member = md.GetMemberReference((MemberReferenceHandle)a.Constructor);
                if (member.Parent.Kind != HandleKind.TypeReference) continue;
                string key = md.GetString(md.GetTypeReference((TypeReferenceHandle)member.Parent).Name);
                if (!new[]{"AssemblyInformationalVersionAttribute", "AssemblyCopyrightAttribute", "AssemblyFileVersionAttribute"}.Contains(key)) continue;
                var value = md.GetBlobReader(a.Value); value.ReadUInt16(); attributes[key] = value.ReadSerializedString() ?? "";
            }
            foreach (var h in md.ManifestResources) {
                var r = md.GetManifestResource(h); string rn = md.GetString(r.Name);
                if (!r.Implementation.IsNil || !(rn.Contains("PawnIo") || rn.StartsWith("Licenses."))) continue;
                var section = pe.GetSectionData(pe.PEHeaders.CorHeader!.ResourcesDirectory.RelativeVirtualAddress);
                var block = section.GetContent((int)r.Offset, section.Length - (int)r.Offset).ToArray();
                int length = BitConverter.ToInt32(block);
                resources.Add(new { name = rn, size = length, sha256 = Convert.ToHexStringLower(SHA256.HashData(block.AsSpan(4, length))) });
            }
        }
    }
    entries.Add(new { name, size, sha256 = Convert.ToHexStringLower(SHA256.HashData(data)), attributes, resources });
    input.Position = next;
}
File.WriteAllText(args[1], JsonSerializer.Serialize(new { format = $"{major}.{minor}", entries }, new JsonSerializerOptions { WriteIndented = true }) + "\n");
Console.WriteLine($"Inspected {count} bundle entries without executing them.");
