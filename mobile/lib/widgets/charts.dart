import 'dart:math';

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';

import '../core/format.dart';
import '../core/theme.dart';

typedef Series = ({String name, Color color, List<num> values});

/// Lines over time with a legend. Touch the chart to read exact values.
class TrendChart extends StatelessWidget {
  const TrendChart({super.key, required this.labels, required this.series});

  final List<String> labels;
  final List<Series> series;

  @override
  Widget build(BuildContext context) {
    final highest = series.expand((s) => s.values).fold<num>(0, max);
    if (labels.isEmpty || highest == 0) {
      return const Text('No messages in this period.', style: TextStyle(color: AppColors.muted));
    }
    final step = _niceStep(highest);
    final labelStyle = TextStyle(fontSize: 12, color: AppColors.muted);
    final labelEvery = max(1, (labels.length / 4).ceil());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 16,
          runSpacing: 4,
          children: [
            for (final s in series)
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(color: s.color, borderRadius: BorderRadius.circular(3)),
                  ),
                  const SizedBox(width: 6),
                  Text('${s.name} ${formatNumber(s.values.fold<num>(0, (a, b) => a + b))}'),
                ],
              ),
          ],
        ),
        const SizedBox(height: 16),
        SizedBox(
          height: 180,
          child: LineChart(
            LineChartData(
              minY: 0,
              maxY: step * (highest / step).ceil(),
              borderData: FlBorderData(show: false),
              gridData: FlGridData(
                drawVerticalLine: false,
                horizontalInterval: step,
                getDrawingHorizontalLine: (_) => const FlLine(color: AppColors.border, strokeWidth: 1),
              ),
              titlesData: FlTitlesData(
                topTitles: const AxisTitles(),
                rightTitles: const AxisTitles(),
                leftTitles: AxisTitles(
                  sideTitles: SideTitles(
                    showTitles: true,
                    reservedSize: 40,
                    interval: step,
                    getTitlesWidget: (value, _) => Text(formatNumber(value.round()), style: labelStyle),
                  ),
                ),
                bottomTitles: AxisTitles(
                  sideTitles: SideTitles(
                    showTitles: true,
                    reservedSize: 28,
                    interval: 1,
                    getTitlesWidget: (value, meta) {
                      final i = value.round();
                      if (i != value || i >= labels.length || i % labelEvery != 0) return const SizedBox.shrink();
                      return SideTitleWidget(
                        meta: meta,
                        fitInside: SideTitleFitInsideData.fromTitleMeta(meta),
                        child: Text(labels[i], style: labelStyle),
                      );
                    },
                  ),
                ),
              ),
              lineTouchData: LineTouchData(
                touchTooltipData: LineTouchTooltipData(
                  fitInsideHorizontally: true,
                  fitInsideVertically: true,
                  getTooltipColor: (_) => AppColors.text,
                  getTooltipItems: (spots) => [
                    for (final (i, spot) in spots.indexed)
                      LineTooltipItem(
                        '${i == 0 ? '${labels[spot.x.round()]}\n' : ''}'
                        '${series[spot.barIndex].name}: ${formatNumber(spot.y.round())}',
                        const TextStyle(color: Colors.white, fontSize: 13),
                      ),
                  ],
                ),
              ),
              lineBarsData: [
                for (final s in series)
                  LineChartBarData(
                    color: s.color,
                    barWidth: 2.5,
                    isCurved: true,
                    preventCurveOverShooting: true,
                    isStrokeCapRound: true,
                    belowBarData: BarAreaData(
                      show: true,
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [s.color.withValues(alpha: 0.16), s.color.withValues(alpha: 0)],
                      ),
                    ),
                    dotData: FlDotData(show: labels.length == 1),
                    spots: [for (final (i, v) in s.values.indexed) FlSpot(i.toDouble(), v.toDouble())],
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  static double _niceStep(num highest) {
    final rough = highest / 4;
    final power = pow(10, (log(max(rough, 1)) / ln10).floor()).toDouble();
    for (final m in [1, 2, 5, 10]) {
      if (m * power >= rough) return m * power;
    }
    return 10 * power;
  }
}

/// Names with bars, longest first.
class BarList extends StatelessWidget {
  const BarList(this.items, {super.key, this.empty = 'Nothing in this period.'});

  final Map<String, num> items;
  final String empty;

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) return Text(empty, style: const TextStyle(color: AppColors.muted));
    final highest = items.values.fold<num>(1, max);
    return Column(
      children: [
        for (final e in items.entries)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text(e.key)),
                      Text(formatNumber(e.value), style: const TextStyle(fontWeight: FontWeight.w600)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  LinearProgressIndicator(
                    value: e.value / highest,
                    minHeight: 6,
                    borderRadius: BorderRadius.circular(3),
                    backgroundColor: AppColors.page,
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
