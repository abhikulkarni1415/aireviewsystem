Add-Type -AssemblyName System.Drawing

$outPath = Join-Path $PWD 'frontend\public\favicon.ico'

function New-PinBitmap($size) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g   = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode    = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode  = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.Clear([System.Drawing.Color]::Transparent)

    $s = $size / 64.0  # scale factor

    # --primary: #145da8  R=20 G=93 B=168
    $pinBrush = New-Object System.Drawing.SolidBrush(
        [System.Drawing.Color]::FromArgb(255, 20, 93, 168))

    # Circular pin head
    $g.FillEllipse($pinBrush,
        [int]([Math]::Round(6*$s)),
        [int]([Math]::Round(2*$s)),
        [int]([Math]::Round(52*$s)),
        [int]([Math]::Round(52*$s)))

    # Triangular pin tail pointing down
    $tailPts = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new([float](20*$s), [float](46*$s)),
        [System.Drawing.PointF]::new([float](44*$s), [float](46*$s)),
        [System.Drawing.PointF]::new([float](32*$s), [float](62*$s))
    )
    $g.FillPolygon($pinBrush, $tailPts)

    # --accent: #f28c28  R=242 G=140 B=40  (orange dot top-right)
    if ($size -ge 32) {
        $accentBrush = New-Object System.Drawing.SolidBrush(
            [System.Drawing.Color]::FromArgb(255, 242, 140, 40))
        $g.FillEllipse($accentBrush,
            [int]([Math]::Round(43*$s)),
            [int]([Math]::Round(2*$s)),
            [int]([Math]::Round(14*$s)),
            [int]([Math]::Round(14*$s)))
        $accentBrush.Dispose()
    }

    # White "W" label
    if ($size -ge 24) {
        $fontSize = [int]([Math]::Round(22 * $s))
        if ($fontSize -lt 8) { $fontSize = 8 }
        $font      = New-Object System.Drawing.Font('Arial', $fontSize,
                         [System.Drawing.FontStyle]::Bold,
                         [System.Drawing.GraphicsUnit]::Pixel)
        $sf = New-Object System.Drawing.StringFormat
        $sf.Alignment     = [System.Drawing.StringAlignment]::Center
        $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
        $rect = [System.Drawing.RectangleF]::new(
            [float](6*$s), [float](4*$s), [float](52*$s), [float](44*$s))
        $textBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
        $g.DrawString('W', $font, $textBrush, $rect, $sf)
        $font.Dispose()
        $textBrush.Dispose()
    }

    $pinBrush.Dispose()
    $g.Dispose()
    return $bmp
}

function Get-PngBytes($bmp) {
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bytes = $ms.ToArray()
    $ms.Dispose()
    return $bytes
}

# Build three sizes for the ICO
$sizes = @(16, 32, 48)
$images = @()
foreach ($sz in $sizes) {
    $bmp       = New-PinBitmap $sz
    $pngBytes  = Get-PngBytes  $bmp
    $bmp.Dispose()
    $images   += ,@{ Size = $sz; Bytes = $pngBytes }
}

# --- Write PNG-in-ICO format (RFC-compliant, no GDI GetHicon) ---
$count      = $images.Count
$headerSize = 6
$dirSize    = 16 * $count
$dataOffset = $headerSize + $dirSize

$ico = [System.Collections.Generic.List[byte]]::new()

# ICO header: reserved(2) + type=1(2) + count(2)
$ico.AddRange([byte[]](0, 0, 1, 0))
$ico.AddRange([System.BitConverter]::GetBytes([uint16]$count))

# Directory entries
$offset = $dataOffset
foreach ($img in $images) {
    $len  = $img.Bytes.Length
    $w    = if ($img.Size -ge 256) { 0 } else { [byte]$img.Size }
    $h    = $w
    $ico.Add($w)                                                           # width
    $ico.Add($h)                                                           # height
    $ico.Add(0)                                                            # colorCount
    $ico.Add(0)                                                            # reserved
    $ico.AddRange([System.BitConverter]::GetBytes([uint16]1))             # planes
    $ico.AddRange([System.BitConverter]::GetBytes([uint16]32))            # bitCount
    $ico.AddRange([System.BitConverter]::GetBytes([uint32]$len))          # size
    $ico.AddRange([System.BitConverter]::GetBytes([uint32]$offset))       # offset
    $offset += $len
}

# PNG payloads
foreach ($img in $images) {
    $ico.AddRange([byte[]]$img.Bytes)
}

[System.IO.File]::WriteAllBytes($outPath, $ico.ToArray())
"done - " + $ico.Count + " bytes written to " + $outPath
