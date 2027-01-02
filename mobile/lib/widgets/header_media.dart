import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/json.dart';
import '../core/session.dart';
import '../core/theme.dart';
import 'common.dart';

/// The kind of file a template can have above its text.
enum HeaderFormat {
  // WhatsApp refuses larger files and other types.
  image('image', 5, ['jpg', 'jpeg', 'png']),
  video('video', 16, ['mp4', '3gp']),
  document('document', 16, ['pdf', 'doc', 'docx', 'xls', 'xlsx']);

  const HeaderFormat(this.label, this.maxMb, this.extensions);

  final String label;
  final int maxMb;
  final List<String> extensions;

  String get article => this == image ? 'an' : 'a';

  bool accepts(String fileName) => extensions.contains(fileName.split('.').last.toLowerCase());

  /// What [template] needs, or null when it has no file above its text.
  static HeaderFormat? of(Json template) {
    for (final part in template.list('components')) {
      if (part.str('type').toUpperCase() == 'HEADER') {
        return values.asNameMap()[part.str('format').toLowerCase()];
      }
    }
    return null;
  }
}

/// A file on the server that WhatsApp can fetch.
class HeaderMedia {
  const HeaderMedia(this.url, this.name);

  final String url;
  final String name;

  /// How the server wants the file next to the template's variables.
  Json variables(HeaderFormat format) => {
    '__header_media_type': format.name.toUpperCase(),
    '__header_media_url': url,
    '__header_media_filename': name,
  };

  /// The file a campaign was made with, or null.
  static HeaderMedia? of(Json campaign) {
    final values = decoded(campaign, 'variable_mappings');
    if (values is! Map) return null;
    final saved = Json.from(values);
    final url = saved.str('__header_media_url');
    return url.isEmpty ? null : HeaderMedia(url, saved.str('__header_media_filename'));
  }
}

/// MySQL can return JSON columns as text.
Object? decoded(Json row, String key) {
  final value = row[key];
  if (value is! String) return value;
  try {
    return jsonDecode(value);
  } on FormatException {
    return null;
  }
}

/// Choose the file above a template's text, from the phone or from files uploaded before.
class HeaderMediaField extends StatefulWidget {
  const HeaderMediaField({super.key, required this.format, required this.value, required this.onChanged});

  final HeaderFormat format;
  final HeaderMedia? value;
  final ValueChanged<HeaderMedia> onChanged;

  @override
  State<HeaderMediaField> createState() => _HeaderMediaFieldState();
}

class _HeaderMediaFieldState extends State<HeaderMediaField> {
  HeaderFormat get _format => widget.format;

  // The phone's gallery has no documents, and the server lets agents use files but not add them.
  late final _canUpload = _format != HeaderFormat.document && context.read<Session>().canManage;

  Future<void> _upload() async {
    final api = context.api;
    await runAction(context, () async {
      final XFile? file;
      try {
        file = _format == HeaderFormat.image
            // Resizing keeps camera photos under WhatsApp's limit and turns iPhone photos into JPEG.
            ? await ImagePicker().pickImage(
                source: ImageSource.gallery,
                maxWidth: 1600,
                maxHeight: 1600,
                imageQuality: 85,
                requestFullMetadata: false,
              )
            : await ImagePicker().pickVideo(source: ImageSource.gallery);
      } catch (_) {
        throw ApiException('Can\'t open this ${_format.label}. Choose another one.');
      }
      if (file == null) return;
      if (!_format.accepts(file.name)) {
        throw ApiException('WhatsApp can\'t send this type of ${_format.label}. Use ${_format.extensions.join(', ')}.');
      }
      if (await file.length() > _format.maxMb * 1024 * 1024) {
        throw ApiException('This ${_format.label} is over ${_format.maxMb} MB. Choose a smaller one.');
      }
      final saved = (await api.upload('/media', file.name, await file.readAsBytes())).obj('data');
      if (mounted) widget.onChanged(HeaderMedia(saved.str('url'), saved.str('original_name', file.name)));
    });
  }

  Future<void> _chooseUploaded() async {
    final picked = await context.open<HeaderMedia>(_UploadedFiles(_format, canUpload: _canUpload));
    if (picked != null && mounted) widget.onChanged(picked);
  }

  @override
  Widget build(BuildContext context) {
    final value = widget.value;
    return LabeledField(
      label: 'Template ${_format.label}',
      help: 'This template is sent with ${_format.article} ${_format.label} above the text.',
      group: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (value != null) ...[
            if (_format == HeaderFormat.image)
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.network(
                  value.url,
                  height: 180,
                  fit: BoxFit.cover,
                  semanticLabel: 'Chosen image',
                  errorBuilder: (_, _, _) => const Text('The image is chosen, but its preview can\'t be shown.'),
                ),
              )
            else
              Text(value.name.isEmpty ? 'File chosen' : value.name),
            const SizedBox(height: 8),
          ],
          if (_canUpload) ...[
            SubmitButton(
              label: '${value == null ? 'Choose' : 'Change'} ${_format.label} from phone',
              outlined: true,
              onPressed: _upload,
            ),
            const SizedBox(height: 8),
          ],
          OutlinedButton(onPressed: _chooseUploaded, child: const Text('Choose from media library')),
        ],
      ),
    );
  }
}

/// Files already in the business's media library. Closes with the chosen one.
class _UploadedFiles extends StatefulWidget {
  const _UploadedFiles(this.format, {required this.canUpload});

  final HeaderFormat format;
  final bool canUpload;

  @override
  State<_UploadedFiles> createState() => _UploadedFilesState();
}

class _UploadedFilesState extends State<_UploadedFiles> with DataLoader<_UploadedFiles, List<Json>> {
  @override
  Future<List<Json>> load() async => (await context.api.get('/media', {
    'type': widget.format.name,
  })).list('data').where((f) => widget.format.accepts(f.str('filename'))).toList();

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text('Choose ${widget.format.article} ${widget.format.label}')),
    body: whenLoaded(
      (files) => RefreshList(
        onRefresh: reload,
        itemCount: files.length,
        empty: EmptyView(
          icon: Icons.perm_media_outlined,
          text: widget.canUpload
              ? 'No ${widget.format.label}s uploaded yet. Go back and choose one from your phone.'
              : 'No ${widget.format.label}s yet. An owner, admin or marketer can add one in the Media Library on the website.',
        ),
        itemBuilder: (context, i) {
          final file = files[i];
          final icon = switch (widget.format) {
            HeaderFormat.image => Icons.image_outlined,
            HeaderFormat.video => Icons.videocam_outlined,
            HeaderFormat.document => Icons.description_outlined,
          };
          return ListTile(
            tileColor: Colors.white,
            leading: SizedBox.square(
              dimension: 48,
              child: widget.format == HeaderFormat.image
                  ? Image.network(
                      file.str('url'),
                      fit: BoxFit.cover,
                      cacheWidth: 144,
                      errorBuilder: (_, _, _) => Icon(icon, color: AppColors.muted),
                    )
                  : Icon(icon, color: AppColors.muted),
            ),
            title: Text(file.str('title', file.str('original_name')), maxLines: 1, overflow: TextOverflow.ellipsis),
            onTap: () =>
                Navigator.pop(context, HeaderMedia(file.str('url'), file.str('original_name', file.str('title')))),
          );
        },
      ),
    ),
  );
}
