# Repackage the existing app logo for Windows. Run manually when ui/logo.png changes.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$ui = Join-Path (Split-Path -Parent $PSScriptRoot) 'ui'
$logo = [Drawing.Bitmap]::new((Join-Path $ui 'logo.png'))
$sizes = @(16,20,24,28,32,36,40,48,56,64,72,80,96,128,256)
$output = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new($output)
try {
  if ($logo.Width -ne $logo.Height -or $logo.Width -lt 256) { throw 'Expected a square logo of at least 256 pixels.' }
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]$sizes.Count)
  $output.SetLength(6 + 16 * $sizes.Count)
  foreach ($size in $sizes) {
    $bitmap = [Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
      $graphics = [Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
        $graphics.DrawImage($logo, [Drawing.Rectangle]::new(0,0,$size,$size))
      } finally { $graphics.Dispose() }

      $entry = $output.Position
      $offset = $output.Length
      $output.Position = $offset
      if ($size -ge 128) {
        $bitmap.Save($output,[Drawing.Imaging.ImageFormat]::Png)
      } else {
        # 32-bit BGRA DIB and a DWORD-aligned 1-bit transparency mask.
        $stride = [int]([Math]::Ceiling($size/32.0) * 4)
        $mask = [byte[]]::new($stride * $size)
        $writer.Write([int]40)
        $writer.Write([int]$size)
        $writer.Write([int](2 * $size))
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([int]0)
        $writer.Write([int](4 * $size * $size))
        $writer.Write([byte[]]::new(16))
        for ($row=0; $row -lt $size; $row++) {
          for ($x=0; $x -lt $size; $x++) {
            $pixel = $bitmap.GetPixel($x,$size-1-$row)
            $writer.Write([int]$pixel.ToArgb())
            if (!$pixel.A) {
              $idx = $row * $stride + ($x -shr 3)
              $mask[$idx] = $mask[$idx] -bor (128 -shr ($x -band 7))
            }
          }
        }
        $writer.Write($mask)
      }
      $length = $output.Length - $offset
      $output.Position = $entry
      $writer.Write([byte]($size -band 255))
      $writer.Write([byte]($size -band 255))
      $writer.Write([uint16]0)
      $writer.Write([uint16]1)
      $writer.Write([uint16]32)
      $writer.Write([uint32]$length)
      $writer.Write([uint32]$offset)
    } finally { $bitmap.Dispose() }
  }
  [IO.File]::WriteAllBytes((Join-Path $ui 'steam-hourforge-x.ico'),$output.ToArray())
} finally {
  $writer.Dispose()
  $output.Dispose()
  $logo.Dispose()
}
