# Decompose a .pptx template into background JPGs + thumbs + positioned text/image slots using PowerPoint COM.
param(
  [string]$InputFile,
  [string]$OutDir,
  [string]$BatchRawDir,
  [string]$TemplatesRoot = 'e:\slide-atelier\templates',
  [int]$MaxSlides = 24
)

$ErrorActionPreference = 'Stop'

function Bgr-ToHex($rgbVal) {
  try {
    $v = [int64]$rgbVal
    if ($v -lt 0) { return '#1A1A1A' }
    $r = $v -band 0xFF
    $g = ($v -shr 8) -band 0xFF
    $b = ($v -shr 16) -band 0xFF
    return ('#{0:X2}{1:X2}{2:X2}' -f $r, $g, $b)
  } catch {
    return '#1A1A1A'
  }
}

function Safe-Get([scriptblock]$sb, $fallback = $null) {
  try { return (& $sb) } catch { return $fallback }
}

function Collect-Shapes($shape, $scaleX, $scaleY, $slideW, $slideH, $slots, $imageSlots, $slideArea) {
  $stype = Safe-Get { [int]$shape.Type } 0
  # msoGroup = 6
  if ($stype -eq 6) {
    $items = Safe-Get { $shape.GroupItems } $null
    if ($items) {
      $cnt = Safe-Get { [int]$items.Count } 0
      for ($k = 1; $k -le $cnt; $k++) {
        $child = Safe-Get { $items.Item($k) } $null
        if ($child) {
          Collect-Shapes $child $scaleX $scaleY $slideW $slideH $slots $imageSlots $slideArea
        }
      }
    }
    return
  }

  $left = Safe-Get { [double]$shape.Left } 0.0
  $top = Safe-Get { [double]$shape.Top } 0.0
  $width = Safe-Get { [double]$shape.Width } 0.0
  $height = Safe-Get { [double]$shape.Height } 0.0
  $rot = Safe-Get { [double]$shape.Rotation } 0.0

  if ($width -le 4 -or $height -le 4) { return }

  # Normalize rotation to [-180, 180]
  while ($rot -gt 180) { $rot -= 360 }
  while ($rot -lt -180) { $rot += 360 }

  # Pictures: msoPicture = 13, msoLinkedPicture = 11, or shape filled with picture (msoFillPicture = 6)
  $fillType = Safe-Get { [int]$shape.Fill.Type } 0
  $isPic = ($stype -eq 13 -or $stype -eq 11 -or $fillType -eq 6)
  $areaRatio = ($width * $height) / [Math]::Max(1.0, $slideArea)

  # Check visible text first
  $hasTf = Safe-Get { [int]$shape.HasTextFrame } 0
  $rawText = ''
  if ($hasTf -eq -1) {
    $rawText = Safe-Get { [string]$shape.TextFrame.TextRange.Text } ''
  }
  $trimmed = ($rawText -replace "[\r\n\v\x0B\x07]+", ' ').Trim()

  if ($isPic -and $areaRatio -ge 0.06 -and $areaRatio -le 0.85 -and $trimmed.Length -eq 0) {
    $imageSlots.Add([ordered]@{
      x = [Math]::Round($left * $scaleX, 1)
      y = [Math]::Round($top * $scaleY, 1)
      w = [Math]::Round($width * $scaleX, 1)
      h = [Math]::Round($height * $scaleY, 1)
    })
    return
  }

  if ($hasTf -eq -1 -and $trimmed.Length -gt 0 -and [Math]::Abs($rot) -le 5) {
    # Skip shapes completely outside slide bounds
    if (($left + $width) -le 0 -or ($top + $height) -le 0 -or $left -ge $slideW -or $top -ge $slideH) {
      Write-Host "  SKIP OOB: ($left,$top,$width,$height) '$trimmed'"
      return
    }
    $tr = $shape.TextFrame.TextRange
    $fontSizePt = Safe-Get { [double]$tr.Font.Size } 18.0
    if ($fontSizePt -le 0 -or $fontSizePt -gt 300) {
      $fontSizePt = Safe-Get { [double]$tr.Characters(1,1).Font.Size } 18.0
    }
    if ($fontSizePt -le 0 -or $fontSizePt -gt 300) { $fontSizePt = 18.0 }

    $boldRaw = Safe-Get { [int]$tr.Font.Bold } 0
    if ($boldRaw -ne -1 -and $boldRaw -ne 0) {
      $boldRaw = Safe-Get { [int]$tr.Characters(1,1).Font.Bold } 0
    }
    $colorRgb = Safe-Get { [int64]$tr.Font.Color.RGB } -1
    if ($colorRgb -lt 0) {
      $colorRgb = Safe-Get { [int64]$tr.Characters(1,1).Font.Color.RGB } 0
    }
    $fontName = Safe-Get { [string]$tr.Font.Name } ''
    if (-not $fontName) {
      $fontName = Safe-Get { [string]$tr.Characters(1,1).Font.Name } 'Noto Sans TC'
    }
    $alignRaw = Safe-Get { [int]$tr.Paragraphs(1).ParagraphFormat.Alignment } 1
    $align = switch ($alignRaw) {
      2 { 'center' }
      3 { 'right' }
      4 { 'justify' }
      default { 'left' }
    }
    $vAnchorRaw = Safe-Get { [int]$shape.TextFrame.VerticalAnchor } 1
    $vAnchor = switch ($vAnchorRaw) {
      3 { 'middle' }
      4 { 'bottom' }
      default { 'top' }
    }

    # Include margins so HTML slot aligns with PowerPoint text box
    $ml = Safe-Get { [double]$shape.TextFrame.MarginLeft } 0.0
    $mr = Safe-Get { [double]$shape.TextFrame.MarginRight } 0.0
    $mt = Safe-Get { [double]$shape.TextFrame.MarginTop } 0.0
    $mb = Safe-Get { [double]$shape.TextFrame.MarginBottom } 0.0

    $slots.Add([ordered]@{
      x        = [Math]::Round(($left + $ml) * $scaleX, 1)
      y        = [Math]::Round(($top + $mt) * $scaleY, 1)
      w        = [Math]::Round([Math]::Max(20, ($width - $ml - $mr) * $scaleX), 1)
      h        = [Math]::Round([Math]::Max(16, ($height - $mt - $mb) * $scaleY), 1)
      text     = ($rawText -replace "\x0B", "`n" -replace "\r", "`n").Trim()
      fontSize = [Math]::Round($fontSizePt * $scaleX, 1)
      bold     = ($boldRaw -eq -1)
      color    = (Bgr-ToHex $colorRgb)
      fontName = $fontName
      align    = $align
      vAnchor  = $vAnchor
    })

    # Also clear text inside embedded PowerPoint Tables so leftover template labels never bake into bg JPG
  $hasTbl = Safe-Get { [int]$shape.HasTable } 0
  if ($hasTbl -eq -1) {
    $tbl = Safe-Get { $shape.Table } $null
    if ($tbl) {
      $rows = Safe-Get { [int]$tbl.Rows.Count } 0
      $cols = Safe-Get { [int]$tbl.Columns.Count } 0
      for ($r = 1; $r -le $rows; $r++) {
        for ($c = 1; $c -le $cols; $c++) {
          try { $tbl.Cell($r, $c).Shape.TextFrame.TextRange.Text = '' } catch {}
        }
      }
    }
    return
  }

  # Clear text only (keeps shape background fill / pill / border intact)
    try {
      $shape.TextFrame.TextRange.Text = ''
    } catch {}
    try {
      $shape.TextFrame2.TextRange.Text = ''
    } catch {}
  } else {
    if ($hasTf -eq -1 -and $trimmed.Length -gt 0) {
      Write-Host "  SKIP ROT=$rot : '$trimmed'"
    }
  }
}

function Clear-ShapeTextOnly($shape) {
  $stype = try { [int]$shape.Type } catch { 0 }
  if ($stype -eq 6) {
    $items = try { $shape.GroupItems } catch { $null }
    if ($null -ne $items) {
      $cnt = try { [int]$items.Count } catch { 0 }
      for ($k = 1; $k -le $cnt; $k++) {
        $child = try { $items.Item($k) } catch { $null }
        if ($null -ne $child) { Clear-ShapeTextOnly $child }
      }
    }
    return
  }
  $hasTf = try { [int]$shape.HasTextFrame } catch { 0 }
  if ($hasTf -eq -1) {
    try { $shape.TextFrame.TextRange.Text = '' } catch {}
    try { $shape.TextFrame2.TextRange.Text = '' } catch {}
  }
  $hasTbl = try { [int]$shape.HasTable } catch { 0 }
  if ($hasTbl -eq -1) {
    $tbl = try { $shape.Table } catch { $null }
    if ($null -ne $tbl) {
      $rows = try { [int]$tbl.Rows.Count } catch { 0 }
      $cols = try { [int]$tbl.Columns.Count } catch { 0 }
      for ($r = 1; $r -le $rows; $r++) {
        for ($c = 1; $c -le $cols; $c++) {
          try { $tbl.Cell($r, $c).Shape.TextFrame.TextRange.Text = '' } catch {}
        }
      }
    }
  }
}

function Decompose-One($app, [string]$pptxPath, [string]$outDir, [int]$maxSlides) {
  $fullIn = (Resolve-Path -LiteralPath $pptxPath).Path
  $pres = $null
  try {
    # Open read-only, untitled=0, withWindow=0
    $pres = $app.Presentations.Open($fullIn, -1, 0, 0)
    $sw = [double]$pres.PageSetup.SlideWidth
    $sh = [double]$pres.PageSetup.SlideHeight
    $ratio = $sw / [Math]::Max(1.0, $sh)
    $count = [int]$pres.Slides.Count

    if ([Math]::Abs($ratio - 1.7778) -gt 0.02) {
      Write-Warning "SKIP $fullIn : aspect ratio $([Math]::Round($ratio, 3)) is not 16:9"
      return $false
    }
    if ($count -lt 8) {
      Write-Warning "SKIP $fullIn : only $count slides (< 8)"
      return $false
    }

    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    $scaleX = 1280.0 / $sw
    $scaleY = 720.0 / $sh
    $slideArea = $sw * $sh

    # Extract theme palette & fonts
    $palette = New-Object System.Collections.Generic.List[string]
    for ($ci = 1; $ci -le 10; $ci++) {
      $rgb = Safe-Get { $pres.SlideMaster.Theme.ThemeColorScheme.Colors($ci).RGB } $null
      if ($null -ne $rgb) {
        $palette.Add((Bgr-ToHex $rgb))
      }
    }
    $majorFont = Safe-Get { [string]$pres.SlideMaster.Theme.ThemeFontScheme.MajorFont.Item(1).Name } ''
    $minorFont = Safe-Get { [string]$pres.SlideMaster.Theme.ThemeFontScheme.MinorFont.Item(1).Name } ''

    $limit = [Math]::Min($count, $maxSlides)
    $slidesOut = New-Object System.Collections.Generic.List[object]

    for ($i = 1; $i -le $limit; $i++) {
      $slide = $pres.Slides.Item($i)
      $idxPad = '{0:D2}' -f $i
      $thumbFile = "thumb-$idxPad.jpg"
      $bgFile = "bg-$idxPad.jpg"
      $thumbPath = [IO.Path]::GetFullPath((Join-Path $outDir $thumbFile))
      $bgPath = [IO.Path]::GetFullPath((Join-Path $outDir $bgFile))

      # 1. Original look thumbnail
      $slide.Export($thumbPath, 'JPG', 480, 270)

      # 2. Collect text slots & image slots, clearing text from shapes
      $slots = New-Object System.Collections.Generic.List[object]
      $imageSlots = New-Object System.Collections.Generic.List[object]
      $shapeCount = Safe-Get { [int]$slide.Shapes.Count } 0
      for ($s = 1; $s -le $shapeCount; $s++) {
        $shp = Safe-Get { $slide.Shapes.Item($s) } $null
        if ($shp) {
          Collect-Shapes $shp $scaleX $scaleY $sw $sh $slots $imageSlots $slideArea
        }
      }

      # 2b. Clear inherited master & customLayout placeholder/footer text (e.g. "CANVA CORPORATION")
      $layoutShapes = Safe-Get { $slide.CustomLayout.Shapes } $null
      if ($layoutShapes) {
        $lc = Safe-Get { [int]$layoutShapes.Count } 0
        for ($s = 1; $s -le $lc; $s++) {
          $shp = Safe-Get { $layoutShapes.Item($s) } $null
          if ($shp) { Clear-ShapeTextOnly $shp }
        }
      }
      $masterShapes = Safe-Get { $pres.SlideMaster.Shapes } $null
      if ($masterShapes) {
        $mc = Safe-Get { [int]$masterShapes.Count } 0
        for ($s = 1; $s -le $mc; $s++) {
          $shp = Safe-Get { $masterShapes.Item($s) } $null
          if ($shp) { Clear-ShapeTextOnly $shp }
        }
      }

      # 2c. Guaranteed post-pass: recursively clear ALL remaining text inside slide shapes/groups/tables
      for ($s = 1; $s -le $shapeCount; $s++) {
        $shp = Safe-Get { $slide.Shapes.Item($s) } $null
        if ($shp) { Clear-ShapeTextOnly $shp }
      }

      # 3. Background image without text
      $slide.Export($bgPath, 'JPG', 1280, 720)

      $slidesOut.Add([ordered]@{
        index      = $i
        bg         = $bgFile
        thumb      = $thumbFile
        slots      = $slots
        imageSlots = $imageSlots
      })
    }

    $rawObj = [ordered]@{
      slideWidth  = [Math]::Round($sw, 2)
      slideHeight = [Math]::Round($sh, 2)
      totalSlides = $count
      exported    = $limit
      theme       = [ordered]@{
        palette   = $palette
        majorFont = $majorFont
        minorFont = $minorFont
      }
      slides      = $slidesOut
    }

    $rawPath = Join-Path $outDir 'raw.json'
    $json = $rawObj | ConvertTo-Json -Depth 8
    [IO.File]::WriteAllText($rawPath, $json, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "DECOMPOSED: $(Split-Path -Leaf $fullIn) -> $outDir ($limit/$count slides)"
    return $true
  } catch {
    Write-Warning "FAILED $fullIn : $($_.Exception.Message)"
    return $false
  } finally {
    if ($null -ne $pres) {
      # Close without saving (SaveChanges = 0? In COM Close() discards if readonly)
      try { $pres.Saved = -1 } catch {}
      try { $pres.Close() } catch {}
      try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pres) } catch {}
    }
  }
}

$app = $null
try {
  $app = New-Object -ComObject PowerPoint.Application
  $app.DisplayAlerts = 1 # ppAlertsNone

  if ($BatchRawDir) {
    $files = Get-ChildItem -LiteralPath $BatchRawDir -Filter '*.pptx' | Sort-Object Name
    $ok = 0; $fail = 0
    foreach ($f in $files) {
      $id = [IO.Path]::GetFileNameWithoutExtension($f.Name)
      $dest = Join-Path $TemplatesRoot $id
      if (Decompose-One $app $f.FullName $dest $MaxSlides) { $ok++ } else { $fail++ }
    }
    Write-Host "BATCH DONE: ok=$ok, skipped/failed=$fail"
  } elseif ($InputFile -and $OutDir) {
    $res = Decompose-One $app $InputFile $OutDir $MaxSlides
    if (-not $res) { exit 1 }
  } else {
    throw 'Provide either -InputFile and -OutDir, or -BatchRawDir.'
  }
} finally {
  if ($null -ne $app) {
    try { $app.Quit() } catch {}
    try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app) } catch {}
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
