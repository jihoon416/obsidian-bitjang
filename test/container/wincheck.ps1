# Runs only inside the test container (see wincheck.mjs). Arguments: script files to check.
$ErrorActionPreference = 'Stop'
if ($env:AG_CONTAINER -ne '1') { throw 'test container only' }
"PowerShell $($PSVersionTable.PSVersion)"
function Report($ok, $text) { if ($ok) { "PASS $text" } else { "FAIL $text" } }
function Parse($source) {
  $tokens = $null; $errors = $null
  $ast = [System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$errors)
  [pscustomobject]@{ Ast = $ast; Tokens = $tokens; Errors = $errors }
}

# Negative controls: the checks below must be able to fail.
Report ((Parse 'if ($x) { "a" ').Errors.Count -gt 0) 'control: parser reports a missing brace'
$rejected = $false
try { Add-Type -TypeDefinition 'public static class AgControl { public static int X => 1; }' -CompilerOptions '-langversion:5' } catch { $rejected = $true }
Report $rejected 'control: C# 6 syntax is rejected with -langversion:5'

$n = 0
foreach ($file in $args) {
  $name = Split-Path $file -Leaf
  $p = Parse (Get-Content -Raw $file)
  Report ($p.Errors.Count -eq 0) "$name parses"
  $p.Errors | ForEach-Object { "  line $($_.Extent.StartLineNumber): $($_.Message)" }

  # Syntax that PowerShell 7 accepts but Windows PowerShell 5.1 does not.
  $new = @($p.Tokens | Where-Object { "$($_.Kind)" -in 'QuestionQuestion','QuestionQuestionEquals','QuestionDot','QuestionLBracket','AndAnd','OrOr' })
  $ternary = @($p.Ast.FindAll({ param($a) $a.GetType().Name -in 'TernaryExpressionAst','PipelineChainAst' }, $true))
  Report ($new.Count + $ternary.Count -eq 0) "$name has no PowerShell-7-only operators"

  # The C# inside single-quoted here-strings, compiled as C# 5 (what 5.1's Add-Type uses).
  $blocks = @($p.Ast.FindAll({ param($a) $a -is [System.Management.Automation.Language.StringConstantExpressionAst] -and "$($a.StringConstantType)" -eq 'SingleQuotedHereString' -and $a.Value -match 'class\s+\w+' }, $true))
  Report ($blocks.Count -gt 0) "$name contains C# ($($blocks.Count) block)"
  foreach ($b in $blocks) {
    $class = [regex]::Match($b.Value, 'class\s+(\w+)').Groups[1].Value
    try {
      $types = Add-Type -TypeDefinition $b.Value -CompilerOptions '-langversion:5' -PassThru
      Report $true "$name C# class $class compiles"
      $types | Where-Object { $_.Name -eq $class } | ForEach-Object {
        $_.GetMethods('Public,Static,DeclaredOnly') | ForEach-Object { "  $($_.ReturnType.Name) $($_.Name)($(($_.GetParameters() | ForEach-Object { $_.ParameterType.Name }) -join ', '))" }
      }
    } catch {
      Report $false "$name C# class $class compiles: $_"
    }
    $n++
  }
}
"compiled blocks: $n"
